package main

import (
	_ "embed"
	"html/template"
	"log"
	"net"
	"net/http"
	"strconv"
	"time"
	_ "time/tzdata"
)

//go:embed inbox.html
var inboxHTML string

//go:embed inbox.css
var inboxCSS []byte

var eastern = func() *time.Location {
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		panic(err)
	}
	return loc
}()

var inboxTemplate = template.Must(template.New("inbox").Funcs(template.FuncMap{
	"date": func(t time.Time) string { return t.In(eastern).Format("Jan 2, 2006 · 3:04 PM MST") },
}).Parse(inboxHTML))

type pageData struct {
	Build                                 string
	Total, Yes, Votes, Bugs, Newer, Older int
	Rows                                  []entry
}

func (s *store) page(page int) (pageData, error) {
	s.mu.RLock()
	index := s.rows
	s.mu.RUnlock()
	data := pageData{Build: version, Total: len(index)}
	for _, item := range index {
		if item.Yes {
			data.Yes++
		}
		if item.Vote {
			data.Votes++
		}
		if item.Bug {
			data.Bugs++
		}
	}
	const perPage = 30
	if page > 1 {
		data.Newer = page - 1
	}
	if page*perPage < data.Total {
		data.Older = page + 1
	}
	for i := len(index) - 1 - (page-1)*perPage; i >= 0 && len(data.Rows) < perPage; i-- {
		e, err := s.read(index[i].ID)
		if err != nil {
			return data, err
		}
		data.Rows = append(data.Rows, e)
	}
	return data, nil
}

// Private listener only. No Service, Ingress or credentials for the inbox.
// Reject other hostnames so a browser can only access it as a localhost page.
func inboxHandler(s *store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "/inbox", 302) })
	mux.HandleFunc("GET /inbox.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Write(inboxCSS)
	})
	mux.HandleFunc("GET /inbox", func(w http.ResponseWriter, r *http.Request) {
		p, _ := strconv.Atoi(r.URL.Query().Get("page"))
		if p < 1 || p > 100000 {
			p = 1
		}
		data, err := s.page(p)
		if err != nil {
			http.Error(w, "inbox unavailable", 503)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if err := inboxTemplate.Execute(w, data); err != nil {
			log.Print(err)
		}
	})
	return headers(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if host != "localhost" && host != "127.0.0.1" && host != "::1" {
			http.NotFound(w, r)
			return
		}
		mux.ServeHTTP(w, r)
	}))
}
