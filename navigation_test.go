package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func startNavigation(mode string, enabled bool) (*hub, *recorder) {
	r := &recorder{}
	h := newHub(r, "127.0.0.1:5187")
	h.dispatch(request{Op: "arm", Mode: mode, Rev: h.s.Rev, Seq: 1, Navigation: enabled}, h.started)
	return h, r
}

func TestNavigationRequiresExplicitDesktopArm(t *testing.T) {
	for _, name := range []string{"forward", "back"} {
		for _, mode := range []string{"desktop", "slides"} {
			for _, allow := range []bool{false, true} {
				h, d := startNavigation(mode, allow)
				q := cmd(h, 0, name)
				q.Navigation = true // A frame cannot grant permission.
				h.dispatch(q, h.started)
				if mode == "desktop" && allow {
					if len(d.log) != 1 || d.log[0].Type != name || h.extras {
						t.Fatal(name, mode, allow, d.log)
					}
				} else if len(d.log) != 0 || h.s.Mode != "off" || h.navigation {
					t.Fatal("navigation crossed modes or permissions", name, mode, allow)
				}
			}
		}
	}
	h, d := newExtra("desktop", true)
	sendExtra(h, 0, "back", 0)
	if len(d.log) != 0 || h.s.Mode != "off" {
		t.Fatal("two-hand permission leaked")
	}
}

func TestNavigationRateAndDrag(t *testing.T) {
	h, d := startNavigation("desktop", true)
	sendExtra(h, 0, "forward", 0)
	sendExtra(h, 449, "back", 0)
	sendExtra(h, 450, "back", 0)
	sendExtra(h, 799, "down", 0)
	sendExtra(h, 900, "forward", 0)
	if len(d.log) != 3 || d.log[0].Type != "forward" || d.log[1].Type != "back" || !d.pressed || !h.drag {
		t.Fatal("navigation during drag or invalid rate", d.log)
	}
	sendExtra(h, 920, "up", 0)
	sendExtra(h, 1000, "forward", 0)
	if len(d.log) != 5 || d.log[4].Type != "forward" || h.drag || d.pressed {
		t.Fatal("normal input not restored", d.log)
	}
}

func TestNavigationBatchRejectsWholeFrame(t *testing.T) {
	for _, actions := range [][]string{{"up", "back"}, {"back", "up"}, {"move", "forward"}, {"forward", "back"}, {"click", "back"}} {
		h, d := startNavigation("desktop", true)
		if actions[0] == "up" {
			sendExtra(h, 0, "down", 0)
		}
		before := len(d.log)
		q := cmd(h, 10, actions[0])
		q.Events = append(q.Events, Event{Type: actions[1]})
		h.dispatch(q, h.started.Add(10*time.Millisecond))
		if len(d.log) != before || h.s.Mode != "off" || h.navigation || h.drag || d.pressed {
			t.Fatal("non-atomic navigation", actions, d.log)
		}
	}
}

func TestNavigationClearedOnLossAndPause(t *testing.T) {
	for _, reason := range []string{"F8", "loss", "timeout", "pause"} {
		h, d := startNavigation("desktop", true)
		stale := cmd(h, 0, "forward")
		switch reason {
		case "F8":
			d.key = "pause"
			h.watch(h.started)
		case "loss":
			q := stale
			q.Tracking = false
			h.dispatch(q, h.started)
		case "timeout":
			h.watch(h.started.Add(time.Second))
		case "pause":
			h.dispatch(request{Op: "pause"}, h.started)
		}
		if h.navigation || h.s.Mode != "off" || len(d.log) != 0 {
			t.Fatal("permission survived", reason)
		}
		armExtra(h, "desktop", 1010, true)
		stale.Seq, stale.Ticket = h.seq+1, 1020
		h.dispatch(stale, h.started.Add(1020*time.Millisecond))
		if h.s.Mode != "desktop" || h.navigation || len(d.log) != 0 {
			t.Fatal("replayed navigation", reason)
		}
		sendExtra(h, 1030, "back", 0)
		if h.s.Mode != "off" || len(d.log) != 0 {
			t.Fatal("new desktop session inherited old permission", reason)
		}
	}
}

func TestNavigationFixedCommandsOnly(t *testing.T) {
	for _, e := range []Event{{Type: "forward", Delta: 1}, {Type: "back", Delta: -1}, {Type: "next"}, {Type: "prev"}, {Type: "vk"}, {Type: "keys"}, {Type: "taskview"}} {
		h, d := startNavigation("desktop", true)
		sendExtra(h, 0, e.Type, e.Delta)
		if h.s.Mode != "off" || len(d.log) != 0 {
			t.Fatal("unexpected action", e)
		}
	}
}

func TestNavigationJSON(t *testing.T) {
	r := &recorder{}
	h := newHub(r, "127.0.0.1:5187")
	for _, body := range []string{
		`{"op":"arm","seq":1,"rev":1,"mode":"desktop","navigation":true}`,
		`{"op":"frame","seq":2,"rev":2,"mode":"desktop","tracking":true,"events":[{"type":"forward"}]}`,
	} {
		req := httptest.NewRequest(http.MethodPost, "http://"+h.host+"/api", strings.NewReader(body))
		req.Header.Set("Origin", "http://"+h.host)
		req.Header.Set("X-ElPilot", h.secret)
		w := httptest.NewRecorder()
		h.serve(w, req)
		if w.Code != http.StatusOK {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if len(r.log) != 1 || r.log[0].Type != "forward" {
		t.Fatal("invalid API route", r.log)
	}
}
