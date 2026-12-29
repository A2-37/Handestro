package main

import (
	"bytes"
	"compress/gzip"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
)

func TestAssetCompressionTransparent(t *testing.T) {
	for name, mime := range map[string]string{
		"index.html":       "text/html; charset=utf-8",
		"web/gesture.mjs":  "text/javascript; charset=utf-8",
		"worker.js":        "text/javascript; charset=utf-8",
		"wasm/core.wasm":   "application/wasm",
		"models/hand.task": "application/octet-stream",
		"fonts/doc.ttf":    "font/ttf",
	} {
		original := bytes.Repeat([]byte{0, 0xff, 0x48, 0x45, 0x4c, 0x50}, 65537)
		var buf bytes.Buffer
		z := gzip.NewWriter(&buf)
		if _, err := z.Write(original); err != nil {
			t.Fatal(err)
		}
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		path := "web/" + name
		files := fstest.MapFS{path + ".epz": {Data: buf.Bytes()}}
		w := httptest.NewRecorder()
		serveAsset(w, files, name)
		if w.Code != 200 || !bytes.Equal(w.Body.Bytes(), original) || w.Header().Get("Content-Type") != mime ||
			w.Header().Get("Content-Length") != strconv.Itoa(len(original)) || w.Header().Get("Content-Encoding") != "" {
			t.Fatalf("invalid decoded response %s: code %d, %v, bytes %d", name, w.Code, w.Header(), w.Body.Len())
		}
		files[path] = &fstest.MapFile{Data: []byte("plain")}
		w = httptest.NewRecorder()
		serveAsset(w, files, name)
		if w.Code != 200 || w.Body.String() != "plain" || w.Header().Get("Content-Length") != "5" {
			t.Fatal("plain file must win over duplicate")
		}
	}
}

func TestAssetStoragePathsArePrivate(t *testing.T) {
	files := fstest.MapFS{"web/core.wasm.epz": {Data: []byte("broken")}, "web/note.txt.epz": {Data: []byte("private")}}
	for name, code := range map[string]int{"core.wasm.epz": 404, "note.txt": 404, "../core.wasm": 404, "unknown.wasm": 404, "core.wasm": 500} {
		w := httptest.NewRecorder()
		serveAsset(w, files, name)
		if w.Code != code || w.Body.Len() != 0 {
			t.Fatalf("unexpected %s response %d", name, w.Code)
		}
	}
	h := newHub(&recorder{}, "127.0.0.1:5187")
	for _, name := range []string{"/", "/classic.html", "/frame.html", "/worker.js", "/wasm/vision_wasm_module_internal.wasm", "/index.html.epz"} {
		w := httptest.NewRecorder()
		h.serve(w, httptest.NewRequest("GET", "http://"+h.host+name, nil))
		if w.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Fatalf("%s lacks nosniff", name)
		}
		if strings.HasSuffix(name, ".epz") {
			if w.Code != 404 {
				t.Fatal("direct compressed route was exposed")
			}
			continue
		}
		if w.Code != 200 || w.Body.Len() == 0 || w.Header().Get("Content-Length") != strconv.Itoa(w.Body.Len()) {
			t.Fatalf("%s size mismatch", name)
		}
		if strings.HasSuffix(name, ".wasm") && !bytes.HasPrefix(w.Body.Bytes(), []byte{0, 'a', 's', 'm'}) {
			t.Fatalf("WASM magic lost for %s", name)
		}
	}
}
