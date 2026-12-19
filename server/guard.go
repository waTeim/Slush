package main

import (
	"fmt"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Only explicitly configured ingress peers may supply one overwritten X-Real-IP.
// An empty list uses the direct peer, including for port-forwarded traffic.
func trustedProxies(value string) ([]netip.Prefix, error) {
	if strings.TrimSpace(value) == "" {
		return nil, nil
	}
	var result []netip.Prefix
	for _, item := range strings.Split(value, ",") {
		prefix, err := netip.ParsePrefix(strings.TrimSpace(item))
		if err != nil || prefix.Bits() == 0 {
			return nil, fmt.Errorf("invalid or unrestricted SLUSH_TRUSTED_PROXY_CIDRS entry %q", item)
		}
		result = append(result, prefix.Masked())
	}
	return result, nil
}

func clientKey(r *http.Request, trusted []netip.Prefix) netip.Addr {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return netip.Addr{} // Unknown peers share one budget.
	}
	addr := peer.Addr().Unmap()
	for _, prefix := range trusted {
		if !prefix.Contains(addr) {
			continue
		}
		if values := r.Header.Values("X-Real-IP"); len(values) == 1 {
			if ip, err := netip.ParseAddr(values[0]); err == nil && ip.Zone() == "" && ip.IsGlobalUnicast() {
				addr = ip.Unmap()
			}
		}
		break
	}
	if addr.Is6() {
		// Treat IPv6 privacy addresses on the same /64 as one source.
		addr = netip.PrefixFrom(addr, 64).Masked().Addr()
	}
	return addr
}

// Each accepted request reserves one interval. A full bucket permits a short
// burst and then replenishes one request per interval.
type bucket struct{ next time.Time }

func (b *bucket) take(now time.Time, burst int, interval time.Duration) time.Duration {
	if b.next.Before(now) {
		b.next = now
	}
	if wait := b.next.Sub(now) - time.Duration(burst-1)*interval; wait > 0 {
		return wait
	}
	b.next = b.next.Add(interval)
	return 0
}

type budget struct {
	requests, artwork, feedback, names bucket
}

const maxSources = 8192

type limiter struct {
	mu        sync.Mutex
	clients   map[netip.Addr]*budget
	overflow  budget
	nextSweep time.Time
}

func (l *limiter) allow(now time.Time, addr netip.Addr, r *http.Request) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !now.Before(l.nextSweep) {
		for key, b := range l.clients {
			if now.After(b.requests.next) && now.After(b.artwork.next) && now.After(b.feedback.next) && now.After(b.names.next) {
				delete(l.clients, key)
			}
		}
		l.nextSweep = now.Add(time.Minute)
	}
	b := l.clients[addr]
	if b == nil {
		if len(l.clients) >= maxSources {
			b = &l.overflow
		} else {
			b = &budget{}
			l.clients[addr] = b
		}
	}
	if wait := b.requests.take(now, 80, 50*time.Millisecond); wait > 0 {
		return wait
	}
	switch {
	case r.Method == http.MethodPost && r.URL.Path == "/api/feedback":
		return b.feedback.take(now, 8, 30*time.Second)
	case r.Method == http.MethodPost && r.URL.Path == "/api/leaderboard":
		return b.names.take(now, 16, 5*time.Second)
	case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, ".png"):
		return b.artwork.take(now, 18, time.Second)
	}
	return 0
}

func guardPublic(next http.Handler, trusted []netip.Prefix) http.Handler {
	limits := limiter{clients: make(map[netip.Addr]*budget)}
	inflight := make(chan struct{}, 64)
	submissions := make(chan struct{}, 8)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Kubernetes probes use the pod directly. Ingress excludes these paths.
		if r.Method == http.MethodGet && (r.URL.Path == "/healthz" || r.URL.Path == "/readyz") {
			next.ServeHTTP(w, r)
			return
		}
		if wait := limits.allow(time.Now(), clientKey(r, trusted), r); wait > 0 {
			w.Header().Set("Retry-After", strconv.Itoa(int((wait+time.Second-1)/time.Second)))
			http.Error(w, "try again later", http.StatusTooManyRequests)
			return
		}
		if r.Method != http.MethodPost && r.ContentLength != 0 {
			http.Error(w, "unexpected request body", http.StatusBadRequest)
			return
		}
		// Keep slow submissions from occupying all the slots for the game.
		slots := inflight
		if r.Method == http.MethodPost {
			slots = submissions
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
			next.ServeHTTP(w, r)
		default:
			w.Header().Set("Retry-After", "2")
			http.Error(w, "busy", http.StatusServiceUnavailable)
		}
	})
}
