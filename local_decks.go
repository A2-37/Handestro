package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

// The public build has an empty shelf. A personal build can pin up to two
// specific files. The client never supplies a filesystem path or a digest.
type pinnedDeck struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Label  string `json:"label"`
	Detail string `json:"detail"`
	digest string
}

var localShelf [2]pinnedDeck

const maxLocalDeck = 2 << 20
const deckFolder = "Kisisel_Sunumlar"

func readPinnedDeck(dir string, deck pinnedDeck) []byte {
	var name string
	switch deck.ID {
	case "deck-1":
		name = "deck-1.html"
	case "deck-2":
		name = "deck-2.html"
	default:
		return nil
	}
	if len(deck.digest) != 64 {
		return nil
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil
	}
	defer root.Close()
	info, err := root.Lstat(deckFolder)
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return nil
	}
	folder, err := root.OpenRoot(deckFolder)
	if err != nil {
		return nil
	}
	defer folder.Close()
	actual, err := folder.Stat(".")
	if err != nil || !os.SameFile(info, actual) {
		return nil
	}
	before, err := folder.Lstat(name)
	if err != nil || !before.Mode().IsRegular() || before.Size() <= 0 || before.Size() > maxLocalDeck {
		return nil
	}
	f, err := folder.Open(name)
	if err != nil {
		return nil
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !opened.Mode().IsRegular() || !os.SameFile(before, opened) || opened.Size() != before.Size() {
		return nil
	}
	b, err := io.ReadAll(io.LimitReader(f, maxLocalDeck+1))
	if err != nil || int64(len(b)) != before.Size() {
		return nil
	}
	sum := sha256.Sum256(b)
	if hex.EncodeToString(sum[:]) != deck.digest {
		return nil
	}
	return b
}

// This POST-only, same-origin transport returns JSON to the trusted main
// panel. The authenticated page inserts its adapter into a temporary copy
// and gives the copy to the existing isolated frame. No HTML route exists.
func (h *hub) deckRequest(w http.ResponseWriter, r *http.Request) bool {
	switch r.URL.Path {
	case "/deck-cards", "/deck-cards/deck-1", "/deck-cards/deck-2":
	default:
		return false
	}
	if r.Host != h.host || r.Method != http.MethodPost || r.URL.RawQuery != "" || r.URL.ForceQuery || r.URL.RawPath != "" ||
		r.ContentLength != 0 || len(r.Header.Values("Origin")) != 1 || r.Header.Get("Origin") != "http://"+h.host ||
		len(r.Header.Values("X-ElPilot")) != 1 || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-ElPilot")), []byte(h.secret)) != 1 {
		w.WriteHeader(http.StatusForbidden)
		return true
	}
	exe, err := os.Executable()
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return true
	}
	serveDeckJSON(w, filepath.Dir(exe), r.URL.Path, localShelf)
	return true
}

func serveDeckJSON(w http.ResponseWriter, dir, endpoint string, shelf [2]pinnedDeck) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	list := make([]pinnedDeck, 0, 2)
	for _, d := range shelf {
		if endpoint != "/deck-cards" && endpoint != "/deck-cards/"+d.ID {
			continue
		}
		buf := readPinnedDeck(dir, d)
		if buf == nil {
			continue
		}
		if endpoint == "/deck-cards" {
			list = append(list, d)
			continue
		}
		json.NewEncoder(w).Encode(struct {
			Content string `json:"content"`
		}{string(buf)})
		return
	}
	if endpoint == "/deck-cards" {
		json.NewEncoder(w).Encode(list)
		return
	}
	w.WriteHeader(http.StatusNotFound)
}
