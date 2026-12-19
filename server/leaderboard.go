package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	boardFile    = "leaderboard.json"
	playerCookie = "slush-player"
)

type record struct {
	Name   string
	Best   int
	Week   string
	Weekly int
}

// One record per browser. The private cookie stays out of the saved file,
// the village simulation and the public standings.
type leaderboard struct {
	mu      sync.Mutex
	dir     string
	players map[string]record
}

func openLeaderboard(dir string) *leaderboard {
	b := &leaderboard{dir: dir, players: make(map[string]record)}
	data, err := os.ReadFile(filepath.Join(dir, boardFile))
	if os.IsNotExist(err) {
		return b
	}
	if err == nil {
		err = json.Unmarshal(data, &b.players)
	}
	if err != nil || b.players == nil {
		log.Printf("leaderboard unavailable, keeping existing file: %v", err)
		return nil
	}
	return b
}

func playerKey(token string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(token)))
}

func browserKey(r *http.Request) string {
	if c, err := r.Cookie(playerCookie); err == nil && c.Value != "" {
		return playerKey(c.Value)
	}
	return ""
}

func (b *leaderboard) nickname(key string) string {
	if b == nil || key == "" {
		return ""
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.players[key].Name
}

var validName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 _-]{0,11}$`)
var reservedName = regexp.MustCompile(`(?i)^(frost|bumble|fizz|pickle|riot|ember|mint|you|bot|guest)$`)

func (b *leaderboard) saveName(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) || r.Header.Get("Content-Type") != "application/json" {
		http.Error(w, "Use the village page to pick a name.", 403)
		return
	}
	var input struct{ Name string }
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid nickname.", 400)
		return
	}
	name := strings.TrimSpace(input.Name)
	if !validName.MatchString(name) {
		http.Error(w, "Start with a letter or number. Use up to 12 letters, numbers, spaces, _ or -.", 400)
		return
	}
	if b == nil {
		http.Error(w, "Scores unavailable. Leave your name blank to play.", 503)
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	key := browserKey(r)
	p, known := b.players[key]
	if !known && len(b.players) >= 4096 {
		http.Error(w, "Names full. Leave yours blank to play.", 503)
		return
	}
	if reservedName.MatchString(name) {
		http.Error(w, "That name belongs to the village. Try another.", 409)
		return
	}
	for id, other := range b.players {
		if id != key && strings.EqualFold(name, other.Name) {
			http.Error(w, "That nickname is taken. Try another.", 409)
			return
		}
	}
	var token string
	if !known {
		token = rand.Text()
		key = playerKey(token)
	}
	if name != p.Name {
		p.Name = name
		next := maps.Clone(b.players)
		next[key] = p
		if err := b.save(next); err != nil {
			log.Printf("saving nickname: %v", err)
			http.Error(w, "Couldn’t save your name. Leave it blank to play.", 503)
			return
		}
	}
	if token != "" {
		http.SetCookie(w, &http.Cookie{Name: playerCookie, Value: token, Path: "/api/", MaxAge: 365 * 24 * 3600,
			HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil || strings.HasPrefix(r.Header.Get("Origin"), "https://")})
	}
	w.WriteHeader(http.StatusNoContent)
}

// Caller holds b.mu. Publish only after a successful atomic replacement.
func (b *leaderboard) save(next map[string]record) error {
	if err := writeJSON(b.dir, boardFile, next); err != nil {
		return err
	}
	b.players = next
	return nil
}

func weekOf(now time.Time) string {
	year, week := now.UTC().ISOWeek()
	return fmt.Sprintf("%04d-W%02d", year, week)
}

// The worker sends one batch when the round ends. Match it to the exact
// controls used for that tick, even if a seat has since changed hands.
func (b *leaderboard) finish(peers [seats]*player, points [seats]int, now time.Time) error {
	if b == nil {
		return nil
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	week := weekOf(now)
	var next map[string]record
	for i, peer := range peers {
		if peer == nil || peer.key == "" || points[i] <= 0 {
			continue
		}
		p, ok := b.players[peer.key]
		if !ok || p.Week == week && points[i] <= p.Weekly {
			continue
		}
		if next == nil {
			next = maps.Clone(b.players)
		}
		p.Week, p.Weekly = week, points[i]
		p.Best = max(p.Best, p.Weekly)
		next[peer.key] = p
	}
	if next == nil {
		return nil
	}
	return b.save(next)
}

type standing struct {
	Name  string `json:"name"`
	Score int    `json:"score"`
	Rank  int    `json:"rank"`
}
type scores struct {
	Top  []standing `json:"top"`
	Me   standing   `json:"me"`
	Best int        `json:"best"`
}

func (b *leaderboard) standings(key string, now time.Time) scores {
	b.mu.Lock()
	defer b.mu.Unlock()
	me, week := b.players[key], weekOf(now)
	out := scores{Top: []standing{}, Me: standing{Name: me.Name}, Best: me.Best}
	for _, p := range b.players {
		if p.Week == week && p.Weekly > 0 {
			out.Top = append(out.Top, standing{Name: p.Name, Score: p.Weekly})
		}
	}
	sort.Slice(out.Top, func(i, j int) bool {
		a, z := out.Top[i], out.Top[j]
		if a.Score == z.Score {
			return a.Name < z.Name
		}
		return a.Score > z.Score
	})
	for i := range out.Top {
		row := &out.Top[i]
		row.Rank = i + 1
		if i > 0 && row.Score == out.Top[i-1].Score {
			row.Rank = out.Top[i-1].Rank
		}
		if row.Name == me.Name {
			out.Me = *row
		}
	}
	out.Top = out.Top[:min(10, len(out.Top))]
	return out
}

func (b *leaderboard) list(w http.ResponseWriter, r *http.Request) {
	if b == nil {
		http.Error(w, "Scores unavailable.", 503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(b.standings(browserKey(r), time.Now()))
}
