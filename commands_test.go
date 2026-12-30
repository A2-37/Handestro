package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func armExtra(h *hub, mode string, at int, extras bool) {
	h.dispatch(request{Op: "arm", Mode: mode, Extras: extras, Ticket: int64(at), Seq: h.seq + 1, Rev: h.s.Rev}, h.started.Add(time.Duration(at)*time.Millisecond))
}
func newExtra(mode string, extras bool) (*hub, *recorder) {
	d := &recorder{}
	h := newHub(d, "127.0.0.1:5187")
	armExtra(h, mode, 0, extras)
	return h, d
}
func sendExtra(h *hub, at int, action string, delta int) {
	q := cmd(h, at, action)
	q.Events[0].Delta = delta
	h.dispatch(q, h.started.Add(time.Duration(at)*time.Millisecond))
}

func TestExtrasRequireDesktopArm(t *testing.T) {
	for _, action := range []string{"zoom", "taskview", "minimize", "maximize"} {
		for _, mode := range []string{"desktop", "slides"} {
			for _, enabled := range []bool{true, false} {
				t.Run(fmt.Sprintf("%s/%s/%t", action, mode, enabled), func(t *testing.T) {
					h, d := newExtra(mode, enabled)
					q := cmd(h, 0, action)
					q.Extras = true // Cannot escalate without the original explicit arm.
					if action == "zoom" {
						q.Events[0].Delta = -1
					}
					h.dispatch(q, h.started)
					ok := enabled && mode == "desktop"
					if ok && (len(d.log) != 1 || d.log[0] != q.Events[0]) {
						t.Fatal(d.log)
					}
					if !ok && (len(d.log) != 0 || h.s.Mode != "off") {
						t.Fatal("unexpected input", d.log, h.s.Mode)
					}
				})
			}
		}
	}
}
func TestExtrasReleaseAndRevision(t *testing.T) {
	h, d := newExtra("desktop", true)
	stale := cmd(h, 0, "minimize")
	h.pause("paused")
	armExtra(h, "desktop", 0, false)
	h.dispatch(stale, h.started)
	if h.extras || len(d.log) != 0 || h.s.Mode != "desktop" {
		t.Fatal("stale request changed state")
	}
	sendExtra(h, 30, "maximize", 0)
	if h.s.Mode != "off" || len(d.log) != 0 {
		t.Fatal("new arm inherited extras")
	}
}
func TestExtrasDisallowedDuringDrag(t *testing.T) {
	h, d := newExtra("desktop", true)
	sendExtra(h, 0, "down", 0)
	sendExtra(h, 25, "zoom", 1)
	sendExtra(h, 55, "taskview", 0)
	sendExtra(h, 75, "minimize", 0)
	sendExtra(h, 95, "maximize", 0)
	if !d.pressed || len(d.log) != 1 || !h.drag {
		t.Fatal("drag command conflict", d.log)
	}
	sendExtra(h, 151, "up", 0)
	sendExtra(h, 201, "taskview", 0)
	if d.pressed || len(d.log) != 3 || d.log[2].Type != "taskview" {
		t.Fatal("did not recover", d.log)
	}
}
func TestExtraZoomDeltaAndFrequency(t *testing.T) {
	for _, bad := range []int{0, -2, 2, 120, -120, 99999} {
		h, d := newExtra("desktop", true)
		sendExtra(h, 1, "zoom", bad)
		if len(d.log) != 0 || h.s.Mode != "off" {
			t.Fatal("invalid delta", bad)
		}
	}
	h, d := newExtra("desktop", true)
	sendExtra(h, 0, "zoom", 1)
	sendExtra(h, 129, "zoom", -1)
	sendExtra(h, 130, "zoom", -1)
	sendExtra(h, 228, "zoom", 1)
	if len(d.log) != 2 || d.log[0].Delta != 1 || d.log[1].Delta != -1 {
		t.Fatal("zoom rate", d.log)
	}
}
func TestWindowActionsShareCooldown(t *testing.T) {
	h, d := newExtra("desktop", true)
	sendExtra(h, 0, "taskview", 0)
	sendExtra(h, 600, "minimize", 0)
	sendExtra(h, 1099, "maximize", 0)
	sendExtra(h, 1100, "maximize", 0)
	sendExtra(h, 1600, "taskview", 0)
	sendExtra(h, 2200, "minimize", 0)
	if len(d.log) != 3 || d.log[0].Type != "taskview" || d.log[1].Type != "maximize" || d.log[2].Type != "minimize" {
		t.Fatal(d.log)
	}
}
func TestExtrasNoGeneralCommands(t *testing.T) {
	for _, action := range []string{"close", "power", "keyboard", "window", "keys", "alt-tab", "Alt+F4", "black"} {
		h, d := newExtra("desktop", true)
		sendExtra(h, 0, action, 0)
		if h.s.Mode != "off" || len(d.log) > 0 {
			t.Fatal(action)
		}
	}
}
func TestExtrasLostTracking(t *testing.T) {
	h, d := newExtra("desktop", true)
	q := cmd(h, 0, "maximize")
	q.Tracking = false
	h.dispatch(q, h.started)
	if len(d.log) > 0 {
		t.Fatal("wrongly sent after loss")
	}
	sendExtra(h, 655, "minimize", 0)
	if h.s.Mode != "off" || len(d.log) > 0 {
		t.Fatal("watchdog")
	}
}
func TestExtrasApiOptIn(t *testing.T) {
	d := &recorder{}
	h := newHub(d, "127.0.0.1:5187")
	for i, body := range []string{
		`{"op":"arm","seq":1,"rev":1,"mode":"desktop","extras":true}`,
		`{"op":"frame","seq":2,"rev":2,"mode":"desktop","tracking":true,"events":[{"type":"zoom","delta":-1}]}`,
	} {
		req := httptest.NewRequest(http.MethodPost, "http://"+h.host+"/api", strings.NewReader(body))
		req.Header.Set("Origin", "http://"+h.host)
		req.Header.Set("X-ElPilot", h.secret)
		w := httptest.NewRecorder()
		h.serve(w, req)
		if w.Code != 200 || len(d.log) != i {
			t.Fatalf("response %d, %s", w.Code, w.Body.String())
		}
	}
}
