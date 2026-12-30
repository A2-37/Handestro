package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// Run only when the browser test dependencies have been explicitly installed.
// Use the embedded site with a real loopback session and the recording driver.
func TestBrowserSession(t *testing.T) {
	if os.Getenv("HANDESTRO_BROWSER_TEST") != "1" {
		t.Skip("Set HANDESTRO_BROWSER_TEST=1 to run Chromium")
	}
	server := httptest.NewUnstartedServer(nil)
	d := &recorder{}
	h := newHub(d, server.Listener.Addr().String())
	server.Config.Handler = http.HandlerFunc(h.serve)
	server.Start()
	defer server.Close()
	cmd := exec.Command("python", "tests/session_smoke.py")
	cmd.Stdin = strings.NewReader(server.URL + "/#" + h.secret)
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	done := make(chan error, 1)
	go func() { done <- cmd.Run() }()
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-tick.C:
			if h.watch(time.Now()) {
				tick.Stop()
				h.Lock()
				quitting := h.quitting
				h.Unlock()
				if !quitting {
					t.Error("unexpected session expiry")
					server.Close()
				}
			}
		case err := <-done:
			t.Log(strings.ReplaceAll(out.String(), h.secret, "[redacted]"))
			if err != nil {
				t.Fatal(err)
			}
			h.Lock()
			defer h.Unlock()
			if !h.quitting || len(d.log) != 0 || h.s.Mode != "off" {
				t.Fatal("expected explicit exit without desktop input")
			}
			return
		}
	}
}
