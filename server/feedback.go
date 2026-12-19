package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type feedback struct {
	ID     string `json:"id"`
	Mode   string `json:"mode"`
	Replay string `json:"replay"`
	Topic  string `json:"topic"`
	Note   string `json:"note"`
}

type entry struct {
	feedback
	Build    string    `json:"build"`
	Received time.Time `json:"received"`
}

var uuid = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func (f feedback) valid() bool {
	return uuid.MatchString(f.ID) &&
		slices.Contains([]string{"Title screen", "Timed round", "Free roam", "Public village"}, f.Mode) &&
		slices.Contains([]string{"", "Yes", "Maybe", "No"}, f.Replay) &&
		slices.Contains([]string{"", "Steering & camera", "Hills & jumps", "Snowballs", "Presents & sleighs", "Scoring", "Performance", "Bug", "Other"}, f.Topic) &&
		(f.Replay != "" || f.Note != "") && utf8.RuneCountInString(f.Note) <= 1000
}

// A single writer owns the volume. Keep just the summary index in memory.
// Each completed JSON file is a durable, independently readable response.
type summary struct {
	ID             string
	Received       time.Time
	Yes, Vote, Bug bool
}

type store struct {
	dir  string
	mu   sync.RWMutex
	rows []summary // oldest first
	ids  map[string]bool
}

func (s *store) index(e entry) {
	s.ids[e.ID] = true
	s.rows = append(s.rows, summary{e.ID, e.Received, e.Replay == "Yes", e.Replay != "", e.Topic == "Bug"})
}

func openStore(dir string) (*store, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	s := &store{dir: dir, ids: make(map[string]bool)}
	if !s.ready() {
		return nil, fmt.Errorf("feedback directory %q is not writable", dir)
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		id, ok := strings.CutSuffix(f.Name(), ".json")
		if !ok || !uuid.MatchString(id) || !f.Type().IsRegular() {
			continue
		}
		e, err := s.read(id)
		if err != nil || e.ID != id || e.Received.IsZero() {
			return nil, fmt.Errorf("cannot load feedback file %s", f.Name())
		}
		s.index(e)
	}
	slices.SortFunc(s.rows, func(a, b summary) int { return a.Received.Compare(b.Received) })
	return s, nil
}

func (s *store) ready() bool {
	f, err := os.CreateTemp(s.dir, ".check-*")
	if err != nil {
		return false
	}
	err = f.Close()
	return os.Remove(f.Name()) == nil && err == nil
}

func (s *store) read(id string) (entry, error) {
	var e entry
	b, err := os.ReadFile(filepath.Join(s.dir, id+".json"))
	if err != nil {
		return e, err
	}
	err = json.Unmarshal(b, &e)
	return e, err
}

var rateLimited = errors.New("feedback limit reached")
var feedbackFull = errors.New("feedback storage limit reached")

// Leave room for filesystem overhead, probes and the existing inbox on the
// default 1 GiB PVC. Never evict previously accepted notes to make space.
const maxEntries = 10_000
const maxFeedbackBytes = 6400

func (s *store) save(f feedback) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ids[f.ID] {
		return nil
	}
	now := time.Now().UTC()
	n := len(s.rows)
	if n >= maxEntries {
		return feedbackFull
	}
	if (n >= 60 && now.Sub(s.rows[n-60].Received) < time.Minute) ||
		(n >= 500 && now.Sub(s.rows[n-500].Received) < time.Hour) {
		return rateLimited
	}
	e := entry{feedback: f, Build: version, Received: now}
	if err := writeJSON(s.dir, f.ID+".json", e); err != nil {
		return err
	}
	s.index(e)
	return nil
}

func writeJSON(dir, name string, value any) error {
	out, err := os.CreateTemp(dir, ".incoming-*")
	if err != nil {
		return err
	}
	defer os.Remove(out.Name())
	if err = json.NewEncoder(out).Encode(value); err == nil {
		err = out.Sync()
	}
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(out.Name(), filepath.Join(dir, name))
}

func sameOrigin(r *http.Request) bool {
	origin, err := url.Parse(r.Header.Get("Origin"))
	site := r.Header.Get("Sec-Fetch-Site")
	return err == nil && len(r.Header.Values("Origin")) == 1 && (origin.Scheme == "https" || origin.Scheme == "http") &&
		strings.EqualFold(origin.Host, r.Host) && origin.Host != "" && origin.User == nil &&
		origin.Path == "" && origin.RawQuery == "" && !origin.ForceQuery && origin.Fragment == "" &&
		(site == "" || site == "same-origin")
}

func (s *store) submit(w http.ResponseWriter, r *http.Request) {
	// Keep feedback working in V6 tabs that were open during the rollout.
	playtest := r.Header.Get("X-Playtest")
	if !sameOrigin(r) || (playtest != "v7" && playtest != "v6") {
		http.Error(w, "same-origin submissions only", 403)
		return
	}
	if kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); kind != "application/json" ||
		len(r.Header.Values("Content-Type")) != 1 || r.Header.Get("Content-Encoding") != "" {
		http.Error(w, "expected JSON", 415)
		return
	}
	if r.ContentLength > maxFeedbackBytes {
		http.Error(w, "invalid body", 413)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFeedbackBytes))
	if err != nil {
		http.Error(w, "invalid body", 413)
		return
	}
	var f feedback
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if dec.Decode(&f) != nil || dec.Decode(new(any)) != io.EOF {
		http.Error(w, "invalid JSON", 400)
		return
	}
	f.Note = strings.TrimSpace(f.Note)
	if !f.valid() {
		http.Error(w, "check your answers", 400)
		return
	}
	if err = s.save(f); errors.Is(err, rateLimited) {
		w.Header().Set("Retry-After", "60")
		http.Error(w, "try again later", 429)
		return
	} else if errors.Is(err, feedbackFull) {
		http.Error(w, "feedback collection paused", http.StatusServiceUnavailable)
		return
	} else if err != nil {
		log.Printf("feedback storage: %v", err)
		http.Error(w, "storage unavailable", 503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintln(w, `{"ok":true}`)
}
