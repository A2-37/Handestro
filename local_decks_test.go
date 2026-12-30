package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCardScope(t *testing.T) {
	h := newHub(&recorder{}, "127.0.0.1:5187")
	origin := "http://" + h.host
	for _, op := range []string{"valid", "get", "secret", "origin", "host", "duplicate", "query", "body"} {
		r := httptest.NewRequest("POST", origin+"/deck-cards", nil)
		r.Header.Set("Origin", origin)
		r.Header.Set("X-ElPilot", h.secret)
		expect := 403
		switch op {
		case "valid":
			expect = 200
		case "get":
			r.Method = "GET"
		case "secret":
			r.Header.Set("X-ElPilot", "")
		case "host":
			r.Host = "localhost:5187"
		case "origin":
			r.Header.Set("Origin", "null")
		case "duplicate":
			r.Header.Add("Origin", origin)
		case "query":
			r.URL.RawQuery = "name=other"
		case "body":
			r.ContentLength = 1
		}
		w := httptest.NewRecorder()
		h.serve(w, r)
		if w.Code != expect || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatalf("%s unexpected status or permissions %d", op, w.Code)
		}
		if expect == 403 && w.Body.Len() != 0 {
			t.Fatal("unexpected data")
		}
		if expect == 200 && (!strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") || strings.Contains(w.Body.String(), h.secret)) {
			t.Fatal("invalid card metadata")
		}
	}
}

func TestPinnedDeckContents(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, deckFolder)
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	raw := []byte("<html>Örnek</html>")
	sum := sha256.Sum256(raw)
	digest := hex.EncodeToString(sum[:])
	cards := [2]pinnedDeck{{ID: "deck-1", Title: "One", digest: digest}, {ID: "deck-2", Title: "Two", digest: digest}}
	for _, deck := range cards {
		if err := os.WriteFile(filepath.Join(path, deck.ID+".html"), raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	metadata := httptest.NewRecorder()
	serveDeckJSON(metadata, dir, "/deck-cards", cards)
	var listed []pinnedDeck
	if json.Unmarshal(metadata.Body.Bytes(), &listed) != nil || len(listed) != 2 || strings.Contains(metadata.Body.String(), digest) || strings.Contains(metadata.Body.String(), "Örnek") {
		t.Fatal("invalid index")
	}
	for _, deck := range cards {
		w := httptest.NewRecorder()
		serveDeckJSON(w, dir, "/deck-cards/"+deck.ID, cards)
		var data struct{ Content string }
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &data) != nil || data.Content != string(raw) || strings.Contains(w.Body.String(), "<html>") {
			t.Fatal("bad JSON envelope")
		}
	}
	for _, name := range []string{"", "other", "../deck-1", "deck-1.html"} {
		if readPinnedDeck(dir, pinnedDeck{ID: name, digest: digest}) != nil {
			t.Fatal("accepted unexpected ID")
		}
	}
	for _, data := range [][]byte{[]byte("<html>Change</html>"), make([]byte, maxLocalDeck+1), nil} {
		if err := os.WriteFile(filepath.Join(path, "deck-1.html"), data, 0600); err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		serveDeckJSON(w, dir, "/deck-cards/deck-1", cards)
		if w.Code != 404 || w.Body.Len() != 0 {
			t.Fatal("served a changed presentation")
		}
	}
}

func TestDeckLinksRejected(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "target")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(target, "deck-1.html")
	data := []byte("test")
	sum := sha256.Sum256(data)
	one := pinnedDeck{ID: "deck-1", digest: hex.EncodeToString(sum[:])}
	if err := os.WriteFile(file, data, 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, deckFolder)
	if err := os.Symlink(target, path); err != nil {
		t.Skip("no local symlink support")
	}
	if readPinnedDeck(dir, one) != nil {
		t.Fatal("linked folder")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(file, filepath.Join(path, "copy.html")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("copy.html", filepath.Join(path, "deck-1.html")); err != nil {
		t.Fatal(err)
	}
	if readPinnedDeck(dir, one) != nil {
		t.Fatal("linked file")
	}
}
