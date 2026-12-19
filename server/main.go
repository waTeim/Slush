package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

var version = "7.0.0-beta.2"

func main() {
	publicAddr := flag.String("listen", "127.0.0.1:5154", "game listener")
	adminPort := flag.Int("inbox-port", 9090, "loopback-only inbox port")
	assets := flag.String("assets", "src", "game directory")
	data := flag.String("data", "data", "private feedback and score directory")
	flag.Parse()
	proxies, err := trustedProxies(os.Getenv("SLUSH_TRUSTED_PROXY_CIDRS"))
	if err != nil {
		log.Fatal(err)
	}
	box, err := openStore(*data)
	if err != nil {
		log.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(*assets, "index.html")); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	public := newServer(*publicAddr, gameHandler(*assets, box, proxies...))
	private := newServer(fmt.Sprintf("127.0.0.1:%d", *adminPort), inboxHandler(box))
	servers := []*http.Server{public, private}
	for _, srv := range servers {
		ln, err := net.Listen("tcp", srv.Addr)
		if err != nil {
			log.Fatal(err)
		}
		go func() {
			if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Fatal(err)
			}
		}()
	}
	log.Printf("SLUSH.EXE %s  game http://%s/  inbox http://%s/inbox", version, public.Addr, private.Addr)
	<-ctx.Done()
	deadline, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, srv := range servers {
		if err := srv.Shutdown(deadline); err != nil {
			log.Print(err)
		}
	}
}

func newServer(address string, handler http.Handler) *http.Server {
	return &http.Server{Addr: address, Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16384}
}

func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("X-Robots-Tag", "noindex, nofollow")
		h.Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
		h.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}

func gameHandler(assets string, box *store, proxies ...netip.Prefix) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if _, err := os.Stat(filepath.Join(assets, "index.html")); err != nil || !box.ready() {
			http.Error(w, "not ready", 503)
			return
		}
		fmt.Fprintln(w, "ready")
	})
	mux.HandleFunc("POST /api/feedback", box.submit)
	board := openLeaderboard(box.dir)
	mux.HandleFunc("GET /api/leaderboard", board.list)
	mux.HandleFunc("POST /api/leaderboard", board.saveName)
	mux.Handle("GET /api/village", &village{physics: filepath.Join(assets, "play", "physics.js"), board: board})
	// Only serve these paths. The feedback directory and inbox never enter the public mux.
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		serveAsset(w, r, filepath.Join(assets, "index.html"))
	})
	icon := func(w http.ResponseWriter, r *http.Request) {
		serveAsset(w, r, filepath.Join(assets, "favicon.svg"))
	}
	mux.HandleFunc("GET /favicon.svg", icon)
	mux.HandleFunc("GET /play/favicon.svg", icon)
	// Extra files in the working directory must never become public by accident.
	for _, name := range []string{
		"physics.js", "render.js", "valley.js", "announcer.js", "voice.js", "tilt.js", "swipe.js", "game.js", "village.js", "beta.js",
		"game.css", "beta.css", "cover.png", "market.png", "village.png",
	} {
		mux.HandleFunc("GET /play/"+name, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-cache")
			serveAsset(w, r, filepath.Join(assets, "play", name))
		})
	}
	return headers(guardPublic(mux, proxies))
}

// Stream regular files in userspace. On restricted macOS hosts sendfile can
// fail after the first 512 bytes despite the file being readable.
func serveAsset(w http.ResponseWriter, r *http.Request, path string) {
	// Keep single-range resumes, but avoid multipart range processing.
	if len(r.Header.Values("Range")) > 1 || strings.Contains(r.Header.Get("Range"), ",") {
		http.Error(w, "request a single range", http.StatusRequestedRangeNotSatisfiable)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), struct{ io.ReadSeeker }{f})
}
