package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestProxyTrust(t *testing.T) {
	for _, bad := range []string{"0.0.0.0/0", "::/0", "invalid", "192.0.2.1/32,"} {
		if _, err := trustedProxies(bad); err == nil {
			t.Fatalf("accepted invalid proxy list %q", bad)
		}
	}
	proxies, err := trustedProxies("192.0.2.10/32, 2001:db8:1::/64")
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "192.0.2.10:7000"
	r.Header.Set("X-Forwarded-For", "203.0.113.2")
	r.Header.Set("X-Real-IP", "198.51.100.4")
	if got := clientKey(r, nil).String(); got != "192.0.2.10" {
		t.Fatal("trusted a caller's address header", got)
	}
	if got := clientKey(r, proxies).String(); got != "198.51.100.4" {
		t.Fatal("verified proxy was ignored", got)
	}
	r.Header.Add("X-Real-IP", "198.51.100.5")
	if got := clientKey(r, proxies).String(); got != "192.0.2.10" {
		t.Fatal("accepted conflicting address headers", got)
	}
	r.RemoteAddr = "[::ffff:192.0.2.11]:80"
	if got := clientKey(r, proxies).String(); got != "192.0.2.11" {
		t.Fatal("failed to normalize IPv4", got)
	}
	r.RemoteAddr = "[2001:db8:2::77]:5000"
	if got := clientKey(r, proxies).String(); got != "2001:db8:2::" {
		t.Fatal("failed to group IPv6 siblings", got)
	}
}

func TestFeedbackThrottle(t *testing.T) {
	box := testBox(t, t.TempDir())
	game := gameHandler("../src", box)
	for i := 0; i < 9; i++ {
		addr := fmt.Sprintf("198.51.100.%d", i+1)
		body := strings.Replace(sample, "53525419", fmt.Sprintf("%08x", i), 1)
		w := sendFrom(game, fmt.Sprintf("192.0.2.1:%d", 5000+i), body, "X-Real-IP", addr, "X-Forwarded-For", addr)
		if i < 8 && w.Code != 200 {
			t.Fatal(i, w.Code)
		}
		if i == 8 && (w.Code != 429 || w.Header().Get("Retry-After") == "") {
			t.Fatal("missing throttle or retry guidance", w.Code)
		}
	}
	if len(box.rows) != 8 {
		t.Fatal("rate-limited request reached storage")
	}
	if sendFrom(game, "192.0.2.2:8000", sample).Code != 200 {
		t.Fatal("blocked unrelated client")
	}
	if get(game, "/").Code != 200 {
		t.Fatal("feedback budget affected game")
	}
}

func TestBudgetsRecoverAndStayBounded(t *testing.T) {
	for _, tc := range []struct {
		method, path string
		burst        int
		refill       time.Duration
	}{
		{"GET", "/unknown", 80, 50 * time.Millisecond},
		{"GET", "/play/cover.png", 18, time.Second},
		{"POST", "/api/feedback", 8, 30 * time.Second},
		{"POST", "/api/leaderboard", 16, 5 * time.Second},
	} {
		now := time.Unix(1000, 0)
		l := limiter{clients: make(map[netip.Addr]*budget)}
		ip := netip.MustParseAddr("192.0.2.1")
		r := httptest.NewRequest(tc.method, tc.path, nil)
		for i := 0; i < tc.burst; i++ {
			if wait := l.allow(now, ip, r); wait != 0 {
				t.Fatal(tc.path, "early throttle", i)
			}
		}
		if wait := l.allow(now, ip, r); wait != tc.refill {
			t.Fatal(tc.path, "wrong delay", wait)
		}
		if wait := l.allow(now.Add(tc.refill), ip, r); wait != 0 {
			t.Fatal(tc.path, "did not recover", wait)
		}
	}
	now := time.Unix(1000, 0)
	l := limiter{clients: make(map[netip.Addr]*budget)}
	ip := netip.MustParseAddr("192.0.2.1")
	r := httptest.NewRequest("GET", "/", nil)
	for i := 0; i < maxSources+12; i++ {
		l.allow(now, ip, r)
		ip = ip.Next()
	}
	if len(l.clients) != maxSources {
		t.Fatal("address table not bounded")
	}
	l.allow(now.Add(time.Minute), ip, r)
	if len(l.clients) != 1 {
		t.Fatal("stale entries not released")
	}
}

func TestPublicSurface(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "play"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "play", "draft.js"), []byte("draft"), 0600); err != nil {
		t.Fatal(err)
	}
	box := testBox(t, t.TempDir())
	if w := get(gameHandler(dir, box), "/play/draft.js"); w.Code != 404 {
		t.Fatal("unlisted file was published")
	}
	h := gameHandler("../src", box)
	for _, path := range []string{"/", "/play/physics.js", "/does-not-exist"} {
		w := get(h, path)
		if w.Header().Get("Cross-Origin-Resource-Policy") != "same-origin" || w.Header().Get("X-Frame-Options") != "DENY" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'none'") || strings.Contains(w.Header().Get("Content-Security-Policy"), "unsafe-inline") {
			t.Fatal("headers", path)
		}
	}
	r := httptest.NewRequest("GET", "/play/game.js", nil)
	r.Header.Set("Range", "bytes=0-2,6-8")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 416 {
		t.Fatal("multipart response allowed")
	}
	r.Header.Set("Range", "bytes=0-2")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 206 || w.Body.Len() != 3 {
		t.Fatal("single range broken")
	}
}

func TestCapacityPreservesExistingNotes(t *testing.T) {
	box := testBox(t, t.TempDir())
	h := gameHandler("../src", box)
	if w := send(h, sample); w.Code != 200 {
		t.Fatal(w.Code)
	}
	box.rows = append(box.rows, make([]summary, maxEntries-1)...)
	if w := send(h, sample); w.Code != 200 {
		t.Fatal("retry lost idempotency")
	}
	if w := send(h, strings.Replace(sample, "53525419", "13525419", 1)); w.Code != 503 {
		t.Fatal("should pause submissions at capacity", w.Code)
	}
	files, err := os.ReadDir(box.dir)
	if err != nil || len(files) != 1 {
		t.Fatal("changed stored notes at capacity")
	}
	if _, err := box.read("53525419-bb91-4001-aead-e127dd3ca262"); err != nil {
		t.Fatal(err)
	}
	if get(h, "/readyz").Code != 200 || get(h, "/").Code != 200 {
		t.Fatal("game unavailable at capacity")
	}
}

func TestFeedbackCannotTakeGameSlots(t *testing.T) {
	entered := make(chan struct{}, 8)
	release := make(chan struct{})
	finished := make(chan int, 8)
	h := guardPublic(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			entered <- struct{}{}
			<-release
		}
		w.WriteHeader(http.StatusOK)
	}), nil)
	defer close(release)
	for i := 0; i < 8; i++ {
		go func(i int) {
			finished <- sendFrom(h, fmt.Sprintf("192.0.2.%d:5000", i+1), sample).Code
		}(i)
	}
	for i := 0; i < 8; i++ {
		select {
		case <-entered:
		case status := <-finished:
			t.Fatal("unexpected response", status)
		case <-time.After(2 * time.Second):
			t.Fatal("worker did not enter handler")
		}
	}
	if got := sendFrom(h, "192.0.2.9:5000", sample); got.Code != 503 {
		t.Fatal("expected busy", got.Code)
	}
	if get(h, "/").Code != 200 || get(h, "/healthz").Code != 200 {
		t.Fatal("game or probe starved")
	}
}
