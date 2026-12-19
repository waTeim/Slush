package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type testWorld struct {
	Time   float64
	People []struct {
		Human bool
		Dash  float64
		Speed float64
	}
}

func villageClient(t *testing.T, server *httptest.Server, seat int) *websocket.Conn {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http")+"/api/village", &websocket.DialOptions{
		HTTPHeader: http.Header{"Origin": {server.URL}}, CompressionMode: websocket.CompressionNoContextTakeover,
	})
	if err != nil {
		t.Fatal(err)
	}
	conn.SetReadLimit(256 * 1024)
	t.Cleanup(func() { conn.CloseNow() })
	_, msg, err := conn.Read(ctx)
	if seat < 0 {
		if websocket.CloseStatus(err) != 4001 {
			t.Fatalf("full village: %s, %v", msg, err)
		}
		return nil
	}
	var hello struct{ Seat *int }
	if err != nil || json.Unmarshal(msg, &hello) != nil || hello.Seat == nil || *hello.Seat != seat {
		t.Fatalf("want seat %d, got %s, %v", seat, msg, err)
	}
	return conn
}

func worldUntil(t *testing.T, conn *websocket.Conn, match func(testWorld) bool) (testWorld, []byte) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	for {
		_, msg, err := conn.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var w testWorld
		if err := json.Unmarshal(msg, &w); err != nil || len(w.People) != seats {
			t.Fatalf("invalid village snapshot: %v", err)
		}
		if match(w) {
			return w, msg
		}
	}
}

func TestSharedVillage(t *testing.T) {
	server := httptest.NewServer(gameHandler("../src", testBox(t, t.TempDir())))
	defer server.Close()
	a := villageClient(t, server, 0)
	first, _ := worldUntil(t, a, func(w testWorld) bool { return w.Time > 0 })
	if !first.People[0].Human || first.People[1].Human {
		t.Fatal("wrong initial roster")
	}
	b := villageClient(t, server, 1)
	if err := b.Write(t.Context(), websocket.MessageText, []byte(`{"go":true,"turn":0.5,"dash":true}`)); err != nil {
		t.Fatal(err)
	}
	// Check actual gameplay from the first player's view, then find the same
	// tick on the second socket. A server that forks on join fails this check.
	changed := func(w testWorld) bool {
		return w.People[1].Human && w.People[1].Dash > 0 && w.People[1].Speed > 15
	}
	wa, ma := worldUntil(t, a, changed)
	wb, mb := worldUntil(t, b, func(w testWorld) bool { return w.Time >= wa.Time })
	for wa.Time != wb.Time {
		if wa.Time < wb.Time {
			wa, ma = worldUntil(t, a, func(w testWorld) bool { return w.Time >= wb.Time })
		} else {
			wb, mb = worldUntil(t, b, func(w testWorld) bool { return w.Time >= wa.Time })
		}
	}
	if !bytes.Equal(ma, mb) || wa.Time <= first.Time {
		t.Fatal("clients received different worlds")
	}
	for i := 2; i < seats; i++ {
		villageClient(t, server, i)
	}
	villageClient(t, server, -1)
	worldUntil(t, b, func(w testWorld) bool {
		for _, p := range w.People {
			if !p.Human {
				return false
			}
		}
		return true
	})
	a.CloseNow()
	handoff, _ := worldUntil(t, b, func(w testWorld) bool { return !w.People[0].Human })
	if handoff.Time <= wa.Time || !handoff.People[1].Human {
		t.Fatal("first player leaving interrupted the match")
	}
	villageClient(t, server, 0)
	rejoin, _ := worldUntil(t, b, func(w testWorld) bool { return w.People[0].Human })
	if rejoin.Time <= handoff.Time {
		t.Fatal("rejoining reset the clock")
	}
}

func TestVillageBoundary(t *testing.T) {
	server := httptest.NewServer(gameHandler("../src", testBox(t, t.TempDir())))
	defer server.Close()
	for _, origin := range []string{"", "https://elsewhere.example"} {
		conn, res, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(server.URL, "http")+"/api/village", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}})
		if err == nil {
			conn.CloseNow()
			t.Fatal("accepted untrusted origin")
		}
		if res == nil || res.StatusCode != 403 {
			t.Fatal(err)
		}
	}
	for _, msg := range []string{`{"points":5000}`, `{"turn":2}`, `{"go":true}{}`, `null`} {
		t.Run(msg, func(t *testing.T) {
			srv := httptest.NewServer(&village{physics: "../src/play/physics.js"})
			defer srv.Close()
			c := villageClient(t, srv, 0)
			ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
			defer cancel()
			if err := c.Write(ctx, websocket.MessageText, []byte(msg)); err != nil {
				t.Fatal(err)
			}
			for {
				_, _, err := c.Read(ctx)
				if err == nil {
					continue
				}
				if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
					t.Fatal(err)
				}
				break
			}
		})
	}
}

func TestVillageControls(t *testing.T) {
	p := &player{last: time.Now(), input: controls{Go: true, Dash: true, Ultra: true, King: true}}
	v := &village{}
	v.players[2] = p
	_, one := v.inputs()
	_, two := v.inputs()
	if !one[2].Dash || !one[2].Ultra || !one[2].King || two[2].controls != (controls{Go: true}) {
		t.Fatal("action edges were lost or repeated")
	}
	p.last = time.Now().Add(-2 * time.Second)
	_, three := v.inputs()
	if three[2].Go {
		t.Fatal("stale steering still applied")
	}
}
