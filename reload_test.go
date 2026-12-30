package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"
)

func TestReloadDisarmsAndReconnects(t *testing.T) {
	h, d := start("desktop")
	now := h.started
	h.dispatch(cmd(h, 1, "down"), now.Add(time.Millisecond))
	if !d.pressed {
		t.Fatal("expected a drag")
	}
	old := request{Op: "detach", Session: h.s.Session}
	stale := cmd(h, 5, "click")
	h.dispatch(old, now.Add(2*time.Millisecond))
	if d.pressed || h.s.Mode != "off" || h.watch(now.Add(time.Second)) {
		t.Fatal("did not release for reload")
	}
	h.dispatch(stale, now.Add(5*time.Millisecond))
	h.dispatch(request{Op: "arm", Mode: "desktop", Seq: 10, Rev: h.s.Rev, Ticket: 10}, now.Add(10*time.Millisecond))
	if len(d.log) != 1 || h.s.Mode != "off" {
		t.Fatal("input during grace")
	}
	h.dispatch(request{Op: "hello"}, now.Add(2*time.Second))
	h.dispatch(old, now.Add(3*time.Second))
	if h.watch(now.Add(10*time.Second)) || h.s.Mode != "off" || d.pressed {
		t.Fatal("late detach closed a new session or restored control")
	}
	h.dispatch(request{Op: "arm", Mode: "slides", Seq: 1, Rev: h.s.Rev, Ticket: 10000}, now.Add(10*time.Second))
	if h.s.Mode != "slides" {
		t.Fatal("explicit restart failed")
	}
}

func TestCloseDeadlineAndExplicitExit(t *testing.T) {
	for _, op := range []string{"close", "quit", "F10"} {
		h, d := start("desktop")
		h.dispatch(request{Op: "detach"}, h.started)
		deadline := h.started.Add(reloadGrace)
		if op == "close" {
			if h.watch(deadline.Add(-time.Millisecond)) || !h.watch(deadline) {
				t.Fatal("close deadline")
			}
		} else {
			if op == "F10" {
				d.key = "quit"
			} else {
				h.dispatch(request{Op: op}, h.started)
			}
			if !h.watch(h.started) {
				t.Fatal("explicit quit delayed", op)
			}
		}
	}
}

func TestModelHeaders(t *testing.T) {
	files := fstest.MapFS{"web/models/test.task": {Data: []byte("model")}}
	w := httptest.NewRecorder()
	serveFile(w, files, "models/test.task", true)
	if w.Code != 200 || w.Body.Len() != 0 || w.Header().Get("Content-Length") != "5" {
		t.Fatal("model probe must omit body")
	}
	h, _ := start("slides")
	for path, status := range map[string]int{"/models/missing.task": 404, "/api": 403, "/index.html": 405} {
		w = httptest.NewRecorder()
		h.serve(w, httptest.NewRequest(http.MethodHead, "http://"+h.host+path, nil))
		if w.Code != status {
			t.Fatal(path, w.Code)
		}
	}
}

func TestPauseCodes(t *testing.T) {
	h, d := start("desktop")
	d.key = "pause"
	h.watch(h.started)
	if h.s.ReasonCode != "hotkey" {
		t.Fatal(h.s)
	}
	h.panelCommand("pause")
	if h.s.ReasonCode != "tray" {
		t.Fatal(h.s)
	}
	h.dispatch(request{Op: "hello"}, h.started)
	if h.s.ReasonCode != "" || h.s.Reason != "" {
		t.Fatal(h.s)
	}
	h, _ = start("desktop")
	h.check(h.started.Add(time.Second))
	if h.s.ReasonCode != "streamStopped" {
		t.Fatal(h.s)
	}
	h, _ = start("slides")
	h.dispatch(request{Op: "frame", Mode: "slides", Rev: h.s.Rev, Seq: 2}, h.started)
	if h.s.ReasonCode != "trackingLost" {
		t.Fatal(h.s)
	}
}
