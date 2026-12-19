package main

import (
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// One instance per game listener. Only the worker advances the world. A seat
// owns controls, never a score, position, clock or player ID supplied by a peer.
const seats = 7

//go:embed village.cjs
var simulation string

type controls struct {
	Turn  float64 `json:"turn"`
	Go    bool    `json:"go"`
	Brake bool    `json:"brake"`
	Dash  bool    `json:"dash"`
	Ultra bool    `json:"ultra"`
}

type player struct {
	frames    chan []byte
	id        uint64
	key, name string
	input     controls
	last      time.Time
}

type village struct {
	physics string
	board   *leaderboard
	mu      sync.Mutex
	players [seats]*player
	nextID  uint64
	running bool
}

func (v *village) join(p *player) int {
	v.mu.Lock()
	defer v.mu.Unlock()
	for _, other := range v.players {
		if other != nil && p.key != "" && p.key == other.key {
			return -2
		}
	}
	for i, other := range v.players {
		if other == nil {
			v.nextID++
			p.id = v.nextID
			v.players[i] = p
			if !v.running {
				v.running = true
				go v.run()
			}
			return i
		}
	}
	return -1
}

func (v *village) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Require a browser Origin even for direct connections. Accept also
	// verifies its host (including nonstandard ports) against the request.
	origin := r.Header.Get("Origin")
	if !strings.HasPrefix(origin, "https://") && !strings.HasPrefix(origin, "http://") {
		http.Error(w, "missing game origin", http.StatusForbidden)
		return
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(256)
	p := &player{frames: make(chan []byte, 1), last: time.Now()}
	if r.URL.Query().Get("named") == "1" {
		p.key = browserKey(r)
		p.name = v.board.nickname(p.key)
		if p.name == "" {
			conn.Close(4002, "Nickname unavailable")
			return
		}
	}
	seat := v.join(p)
	if seat == -2 {
		conn.Close(4003, "Already playing")
		return
	}
	if seat < 0 {
		conn.Close(4001, "Village full")
		return
	}
	defer func() {
		v.mu.Lock()
		if v.players[seat] == p {
			v.players[seat] = nil
		}
		v.mu.Unlock()
	}()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	go func() {
		defer cancel()
		v.readControls(ctx, p, conn)
	}()
	write := func(data []byte) error {
		deadline, stop := context.WithTimeout(ctx, 3*time.Second)
		defer stop()
		return conn.Write(deadline, websocket.MessageText, data)
	}
	if write([]byte(fmt.Sprintf(`{"seat":%d}`, seat))) != nil {
		return
	}
	for {
		select {
		case <-ctx.Done():
			return
		case data, ok := <-p.frames:
			if !ok || write(data) != nil {
				return
			}
		}
	}
}

func (v *village) readControls(ctx context.Context, p *player, conn *websocket.Conn) {
	var rate bucket
	for {
		deadline, stop := context.WithTimeout(ctx, 12*time.Second)
		kind, data, err := conn.Read(deadline)
		stop()
		if err != nil {
			return
		}
		// Older tabs can still send a crown press. Only the simulation
		// clock starts a storm, so discard it before forwarding controls.
		var input *struct {
			controls
			LegacyKing bool `json:"king"`
		}
		d := json.NewDecoder(bytes.NewReader(data))
		d.DisallowUnknownFields()
		now := time.Now()
		if kind != websocket.MessageText || rate.take(now, 30, time.Second/60) > 0 ||
			d.Decode(&input) != nil || input == nil || d.Decode(new(any)) != io.EOF || input.Turn < -1 || input.Turn > 1 {
			conn.Close(websocket.StatusPolicyViolation, "Invalid controls")
			return
		}
		v.mu.Lock()
		// Hold button edges until consumed, even if a steering update follows.
		input.Dash = input.Dash || p.input.Dash
		input.Ultra = input.Ultra || p.input.Ultra
		p.input, p.last = input.controls, now
		v.mu.Unlock()
	}
}

type command struct {
	controls
	ID   uint64 `json:"id"`
	Name string `json:"name,omitempty"`
}

func (v *village) inputs() ([seats]*player, [seats]*command) {
	v.mu.Lock()
	defer v.mu.Unlock()
	var frame [seats]*command
	for i, p := range v.players {
		if p == nil {
			continue
		}
		if time.Since(p.last) > time.Second {
			p.input = controls{}
		}
		frame[i] = &command{p.input, p.id, p.name}
		p.input.Dash, p.input.Ultra = false, false
	}
	return v.players, frame
}

func (v *village) broadcast(peers [seats]*player, frame []byte) {
	for _, p := range peers {
		if p == nil {
			continue
		}
		// Each frame is self-contained. A slow phone skips old frames
		// instead of slowing down the other six players.
		select {
		case <-p.frames:
		default:
		}
		p.frames <- frame
	}
}

func (v *village) run() {
	err := v.simulate()
	v.mu.Lock()
	defer v.mu.Unlock()
	v.running = false
	if err != nil {
		log.Printf("village stopped: %v", err)
		for i, p := range v.players {
			if p != nil {
				close(p.frames)
				v.players[i] = nil
			}
		}
	} else if v.players != [seats]*player{} {
		// A connection arrived while the empty worker was shutting down.
		v.running = true
		go v.run()
	}
}

func (v *village) simulate() error {
	path, err := filepath.Abs(v.physics)
	if err != nil {
		return err
	}
	cmd := exec.Command("node", "--max-old-space-size=48", "-e", simulation, path)
	cmd.Stderr = os.Stderr
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err = cmd.Start(); err != nil {
		return err
	}
	defer func() { cmd.Process.Kill(); cmd.Wait() }()

	send := json.NewEncoder(in)
	frames := bufio.NewScanner(out)
	frames.Buffer(make([]byte, 32768), 256*1024)
	// Each exchange advances four of the game's 90 Hz physics ticks.
	ticker := time.NewTicker(4 * time.Second / 90)
	defer ticker.Stop()
	watchdog := time.AfterFunc(5*time.Second, func() { cmd.Process.Kill() })
	defer watchdog.Stop()
	for range ticker.C {
		peers, inputs := v.inputs()
		if peers == [seats]*player{} {
			return nil
		}
		if err := send.Encode(inputs); err != nil {
			return err
		}
		if !frames.Scan() {
			if err := frames.Err(); err != nil {
				return err
			}
			return io.ErrUnexpectedEOF
		}
		// On the final tick the worker sends a private score array before
		// the results frame. Commit it before anyone requests the board.
		if bytes.HasPrefix(frames.Bytes(), []byte("[")) {
			var points [seats]int
			if err := json.Unmarshal(frames.Bytes(), &points); err != nil {
				return err
			}
			if err := v.board.finish(peers, points, time.Now()); err != nil {
				log.Printf("saving scores: %v", err)
			}
			if !frames.Scan() {
				return io.ErrUnexpectedEOF
			}
		}
		watchdog.Reset(5 * time.Second)
		v.broadcast(peers, bytes.Clone(frames.Bytes()))
	}
	return nil
}
