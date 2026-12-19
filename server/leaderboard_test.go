package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func nameRequest(h http.Handler, cookie *http.Cookie, body, origin string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "http://game.test/api/leaderboard", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", origin)
	if cookie != nil {
		req.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func TestBrowserRecords(t *testing.T) {
	dir := t.TempDir()
	b := openLeaderboard(dir)
	save := http.HandlerFunc(b.saveName)
	const origin = "https://game.test"
	const request = `{"name":"Mogul"}`
	for _, body := range []string{`{"name":"<script>"}`, `{"name":" "}`, `{"name":"LongerThanTwelve"}`, `{"name":"Mogul","score":12000}`, request + request} {
		if r := nameRequest(save, nil, body, origin); r.Code != 400 {
			t.Fatalf("accepted %s", body)
		}
	}
	if r := nameRequest(save, nil, request, "https://elsewhere.test"); r.Code != 403 {
		t.Fatal("accepted another origin")
	}
	r := nameRequest(save, nil, request, origin)
	if r.Code != 204 {
		t.Fatal(r.Body)
	}
	cookie := r.Result().Cookies()[0]
	if !cookie.HttpOnly || !cookie.Secure || cookie.MaxAge <= 0 || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/api/" {
		t.Fatal("invalid browser cookie")
	}
	for _, name := range []string{"mogul", "Fizz"} {
		if w := nameRequest(save, nil, fmt.Sprintf(`{"name":%q}`, name), origin); w.Code != 409 {
			t.Fatal("nickname collision", name)
		}
	}
	sunday := time.Date(2026, 12, 20, 23, 59, 59, 0, time.UTC)
	key := playerKey(cookie.Value)
	peers := [seats]*player{{key: key}, {}, nil}
	for _, n := range []int{120, 250, 180} {
		if err := b.finish(peers, [seats]int{n, 8000, 9000}, sunday); err != nil {
			t.Fatal(err)
		}
	}
	if r := nameRequest(save, cookie, `{"name":"Powder"}`, origin); r.Code != 204 {
		t.Fatal(r.Body)
	}
	b = openLeaderboard(dir)
	got := b.standings(key, sunday)
	if len(got.Top) != 1 || got.Top[0] != (standing{"Powder", 250, 1}) || got.Me != got.Top[0] || got.Best != 250 {
		t.Fatal(got)
	}
	monday := sunday.Add(time.Second)
	if got := b.standings(key, monday); len(got.Top) != 0 || got.Best != 250 || got.Me.Score != 0 {
		t.Fatal(got)
	}
	if err := b.finish(peers, [seats]int{35}, monday); err != nil {
		t.Fatal(err)
	}
	got = b.standings(key, monday)
	if got.Me.Score != 35 || got.Best != 250 {
		t.Fatal(got)
	}
	raw, err := os.ReadFile(filepath.Join(dir, boardFile))
	if err != nil || bytes.Contains(raw, []byte(cookie.Value)) {
		t.Fatal("missing board or plaintext token on disk")
	}
	if box := testBox(t, dir); len(box.rows) != 0 {
		t.Fatal("leaderboard appeared in inbox")
	}
}

func TestWeeklyRanking(t *testing.T) {
	b := openLeaderboard(t.TempDir())
	now := time.Now()
	for i := 0; i < 12; i++ {
		b.players[fmt.Sprint(i)] = record{Name: fmt.Sprintf("Snow%02d", i), Weekly: 100 - i/2, Best: 300, Week: weekOf(now)}
	}
	board := b.standings("11", now)
	if len(board.Top) != 10 || board.Top[0].Name != "Snow00" || board.Top[1].Rank != 1 || board.Top[2].Rank != 3 || board.Me.Rank != 11 || board.Best != 300 {
		t.Fatal(board)
	}
}

// Use the real worker and socket with a short, deterministic test round.
func TestVillageLeaderboard(t *testing.T) {
	dir := t.TempDir()
	assets := t.TempDir()
	if err := os.Mkdir(filepath.Join(assets, "play"), 0700); err != nil {
		t.Fatal(err)
	}
	fixture := `module.exports={DURATION:0.4,newRound(){return {people:Array.from({length:7},()=>({points:900,mass:0})),time:0,world:[],balls:[],stars:[]}},step(g,dt){g.time+=dt;for(const p of g.people)p.points+=p.human?1:3}}`
	if err := os.WriteFile(filepath.Join(assets, "play", "physics.js"), []byte(fixture), 0600); err != nil {
		t.Fatal(err)
	}
	h := gameHandler(assets, testBox(t, dir))
	w := nameRequest(h, nil, `{"name":"Drift"}`, "http://game.test")
	if w.Code != 204 {
		t.Fatalf("%d: %s", w.Code, w.Body)
	}
	cookie := w.Result().Cookies()[0]
	srv := httptest.NewServer(h)
	defer srv.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/village?named=1", &websocket.DialOptions{
		HTTPHeader: http.Header{"Origin": {srv.URL}, "Cookie": {cookie.String()}},
	})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(data, []byte(cookie.Value)) || bytes.Contains(data, []byte(playerKey(cookie.Value))) {
			t.Fatal("private identifier in shared frame")
		}
		var f struct {
			Remaining int
			People    []struct {
				Nickname       string
				Earned, Points int
			}
		}
		if err = json.Unmarshal(data, &f); err != nil {
			t.Fatal(err)
		}
		if f.Remaining == 0 {
			continue
		}
		me := f.People[0]
		if me.Nickname != "Drift" || me.Points != 936 || me.Earned != 36 {
			t.Fatal(me)
		}
		break
	}
	for _, handler := range []http.Handler{h, gameHandler(assets, testBox(t, dir))} {
		for _, named := range []bool{false, true} {
			req := httptest.NewRequest("GET", "http://game.test/api/leaderboard", nil)
			if named {
				req.AddCookie(cookie)
			}
			out := httptest.NewRecorder()
			handler.ServeHTTP(out, req)
			var board scores
			if err = json.Unmarshal(out.Body.Bytes(), &board); err != nil {
				t.Fatal(err)
			}
			if len(board.Top) != 1 || board.Top[0].Score != 36 || board.Top[0].Name != "Drift" || named != (board.Best == 36) || named != (board.Me.Name == "Drift") {
				t.Fatal(board)
			}
			if bytes.Contains(out.Body.Bytes(), []byte(playerKey(cookie.Value))) {
				t.Fatal("player key on board")
			}
		}
	}
}
