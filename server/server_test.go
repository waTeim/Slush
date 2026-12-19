package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"sync"
	"testing"
)

func testBox(t *testing.T, dir string) *store {
	t.Helper()
	box, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	return box
}

func get(h http.Handler, url string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", url, nil))
	return w
}

func send(h http.Handler, body string, headers ...string) *httptest.ResponseRecorder {
	return sendFrom(h, "192.0.2.1:5000", body, headers...)
}

func sendFrom(h http.Handler, peer, body string, headers ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "http://game.test/api/feedback", strings.NewReader(body))
	req.RemoteAddr = peer
	req.Header.Set("Origin", "https://game.test") // TLS terminates at the ingress
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Playtest", "v6")
	for i := 0; i < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

const sample = `{"id":"53525419-bb91-4001-aead-e127dd3ca262","mode":"Free roam","topic":"Bug","replay":"Maybe","note":"<script>test()</script>"}`

func TestAssetsAndPublicBoundary(t *testing.T) {
	box := testBox(t, t.TempDir())
	game := gameHandler("../src", box)
	page := get(game, "/")
	if page.Code != 200 || !strings.Contains(page.Body.String(), `name="delivery" content="online"`) {
		t.Fatal("missing game page")
	}
	assets := regexp.MustCompile(`(?:src|href)="(/[^"]+)"`).FindAllStringSubmatch(page.Body.String(), -1)
	if len(assets) < 10 {
		t.Fatalf("only %d asset references", len(assets))
	}
	for _, m := range assets {
		r := get(game, m[1])
		if r.Code != 200 || r.Body.Len() == 0 {
			t.Errorf("unavailable %s", m[1])
		}
	}
	for path, want := range map[string]int{"/healthz": 200, "/readyz": 200, "/play/announcer.js": 200, "/play/voice.js": 200, "/play/market.png": 200, "/play/village.png": 200,
		"/inbox": 404, "/inbox.css": 404, "/api/feedback": 405, "/data": 404, "/.git/config": 404, "/play/": 404, "/play/.env": 404, "/play/..%2fserver%2finbox.css": 404} {
		if got := get(game, path).Code; got != want {
			t.Errorf("%s status %d, want %d", path, got, want)
		}
	}
	if err := os.RemoveAll(box.dir); err != nil {
		t.Fatal(err)
	}
	if get(game, "/readyz").Code != 503 || get(game, "/healthz").Code != 200 {
		t.Fatal("probes should distinguish storage from process health")
	}
}

func TestSaveRestartAndInbox(t *testing.T) {
	dir := t.TempDir()
	box := testBox(t, dir)
	h := gameHandler("../src", box)
	var group sync.WaitGroup
	for i := 0; i < 8; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			w := send(h, sample)
			if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"ok":true}` {
				t.Errorf("unexpected response %d", w.Code)
			}
		}()
	}
	group.Wait()
	rebuilt := testBox(t, dir)
	if send(gameHandler("../src", rebuilt), sample).Code != 200 {
		t.Fatal("retry failed")
	}
	data, err := rebuilt.page(1)
	if err != nil || data.Build != version || data.Total != 1 || data.Votes != 1 || data.Yes != 0 || data.Bugs != 1 || data.Rows[0].Build != version {
		t.Fatalf("saved data %+v %v", data, err)
	}
	inbox := inboxHandler(rebuilt)
	if get(inbox, "http://game.test/inbox").Code != 404 {
		t.Fatal("inbox accepted external host")
	}
	response := get(inbox, "http://127.0.0.1:9090/inbox")
	body := response.Body.String()
	if response.Code != 200 || !strings.Contains(body, "&lt;script&gt;test()&lt;/script&gt;") || strings.Contains(body, "<script>") || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("bad inbox response")
	}
}

func TestInputLimits(t *testing.T) {
	box := testBox(t, t.TempDir())
	game := gameHandler("../src", box)
	for i, tc := range []struct {
		want    int
		body    string
		headers []string
	}{
		{403, sample, []string{"Origin", "https://elsewhere.test"}},
		{403, sample, []string{"Origin", "https://game.test?foo"}},
		{415, sample, []string{"Content-Encoding", "gzip"}},
		{403, sample, []string{"X-Playtest", ""}},
		{403, sample, []string{"Sec-Fetch-Site", "cross-site"}},
		{415, sample, []string{"Content-Type", "text/plain"}},
		{413, strings.Repeat(" ", 6600), nil},
		{400, strings.Replace(sample, "Maybe", "bad", 1), nil},
		{400, strings.Replace(sample, "Free roam", "Fake", 1), nil},
		{400, strings.Replace(sample, "Bug", "Not a topic", 1), nil},
		{400, strings.Replace(sample, "53525419", "../", 1), nil},
		{400, strings.Replace(sample, "test()", strings.Repeat("x", 1001), 1), nil},
		{400, sample + "{}", nil},
		{400, strings.Replace(sample, `"note":`, `"other":`, 1), nil},
		{400, `{"id":"53525419-bb91-4001-aead-e127dd3ca262","mode":"Title screen","note":"   "}`, nil},
	} {
		// Each case gets a fresh rate budget so it reaches input validation.
		if w := sendFrom(game, fmt.Sprintf("192.0.2.%d:5000", i+1), tc.body, tc.headers...); w.Code != tc.want {
			t.Errorf("got status %d, wanted %d", w.Code, tc.want)
		}
	}
	if len(box.rows) != 0 {
		t.Fatal("unexpected write")
	}
}

func TestPagesAndRateCap(t *testing.T) {
	box := testBox(t, t.TempDir())
	game := gameHandler("../src", box)
	for i := 0; i < 61; i++ {
		data, _ := json.Marshal(feedback{ID: fmt.Sprintf("53525419-bb91-4001-aead-%012d", i), Mode: "Timed round", Note: fmt.Sprint(i)})
		want := 200
		if i == 60 {
			want = 429
		}
		// Exercise the global cap across many independent clients.
		if w := sendFrom(game, fmt.Sprintf("192.0.2.%d:5000", i+1), string(data)); w.Code != want {
			t.Errorf("response %d status %d", i, w.Code)
		}
	}
	first, err := box.page(1)
	if err != nil || first.Older != 2 || first.Total != 60 || first.Votes != 0 || len(first.Rows) != 30 || first.Rows[0].Note != "59" {
		t.Fatal("bad first page")
	}
	last, err := box.page(2)
	if err != nil || last.Newer != 1 || last.Older != 0 || len(last.Rows) != 30 || last.Rows[29].Note != "0" {
		t.Fatal("bad last page")
	}
}

func TestNetworkAssetDelivery(t *testing.T) {
	srv := httptest.NewServer(gameHandler("../src", testBox(t, t.TempDir())))
	defer srv.Close()
	for _, path := range []string{"index.html", "play/game.js", "play/tilt.js", "play/swipe.js", "play/cover.png"} {
		route := "/" + path
		if path == "index.html" {
			route = "/"
		}
		response, err := srv.Client().Get(srv.URL + route)
		if err != nil {
			t.Fatal(err)
		}
		got, err := io.ReadAll(response.Body)
		response.Body.Close()
		if err != nil {
			t.Fatal(err)
		}
		expected, err := os.ReadFile("../src/" + path)
		if err != nil || !bytes.Equal(got, expected) {
			t.Fatalf("incomplete response %s", path)
		}
	}
}
