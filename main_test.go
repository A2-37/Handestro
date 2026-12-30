package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type recorder struct {
	log     []Event
	pressed bool
	key     string
}

func (d *recorder) Apply(e Event, s int) error {
	d.log = append(d.log, e)
	d.pressed = e.Type == "down" || d.pressed && e.Type != "up"
	return nil
}
func (d *recorder) Hotkey() string      { return d.key }
func (d *recorder) Release()            { d.pressed = false }
func (d *recorder) Monitors() []Monitor { return []Monitor{{Name: "Test", Width: 1280, Height: 720}} }
func start(mode string) (*hub, *recorder) {
	r := &recorder{}
	h := newHub(r, "127.0.0.1:5187")
	h.dispatch(request{Mode: mode, Op: "arm", Rev: 1, Seq: 1}, h.started)
	return h, r
}
func cmd(h *hub, t int, typ string) request {
	return request{Mode: h.s.Mode, Op: "frame", Tracking: true, Ticket: int64(t), Seq: h.seq + 1, Rev: h.s.Rev, Events: []Event{{Type: typ, X: .4, Y: .6}}}
}
func TestFailClosed(t *testing.T) {
	for _, why := range []string{"F8", "F10", "timeout", "lost", "pause", "bad", "late", "mode", "coordinate"} {
		t.Run(why, func(t *testing.T) {
			h, d := start("desktop")
			h.dispatch(cmd(h, 1, "down"), h.started.Add(time.Millisecond))
			if !d.pressed {
				t.Fatal("drag missing")
			}
			q := cmd(h, 50, "click")
			switch why {
			case "F8":
				d.key = "pause"
				h.watch(h.started)
			case "F10":
				d.key = "quit"
				if !h.watch(h.started) {
					t.Fatal("no quit")
				}
			case "timeout":
				h.watch(h.started.Add(time.Second))
			case "lost":
				q.Tracking = false
			case "pause":
				q.Op = "pause"
			case "bad":
				q.Events[0].Type = "type"
			case "mode":
				q.Mode = "slides"
			case "coordinate":
				q.Events[0].X = 1.05
			case "late":
				q.Ticket = -500
			}
			h.dispatch(q, h.started.Add(50*time.Millisecond))
			if d.pressed || len(d.log) != 1 {
				t.Fatal("button stuck or extra event")
			}
		})
	}
}
func TestBoundary(t *testing.T) {
	for _, mode := range []string{"desktop", "slides"} {
		h, d := start(mode)
		var valid, invalid = "click", "next"
		if mode == "slides" {
			valid, invalid = invalid, valid
		}
		q := cmd(h, 0, valid)
		h.dispatch(q, h.started)
		h.dispatch(q, h.started)
		h.dispatch(cmd(h, 0, valid), h.started)
		h.dispatch(cmd(h, 0, invalid), h.started)
		if len(d.log) != 1 || h.s.Mode != "off" {
			t.Fatal("boundary", mode)
		}
	}
}
func TestAPI(t *testing.T) {
	h, d := start("desktop")
	for _, v := range []string{"origin", "host", "secret", "extra", "get", "ok"} {
		payload := "{\"op\":\"frame\",\"seq\":2,\"rev\":2,\"mode\":\"desktop\",\"tracking\":true,\"events\":[{\"type\":\"click\",\"x\":0.2,\"y\":0.6}]}"
		if v == "extra" {
			payload += "{}"
		}
		r := httptest.NewRequest("POST", "http://"+h.host+"/api", strings.NewReader(payload))
		r.Header.Set("Origin", "http://"+h.host)
		r.Header.Set("X-ElPilot", h.secret)
		switch v {
		case "origin":
			r.Header.Set("Origin", "null")
		case "host":
			r.Host = "test.invalid"
		case "secret":
			r.Header.Del("X-ElPilot")
		case "get":
			r.Method = http.MethodGet
		}
		w := httptest.NewRecorder()
		h.serve(w, r)
		if v == "ok" {
			if w.Code != 200 || len(d.log) != 1 {
				t.Fatal("auth")
			}
		} else if w.Code < 400 || len(d.log) != 0 {
			t.Fatal(v)
		}
	}
}
func TestDelayedUpAfterPoll(t *testing.T) {
	h, d := start("desktop")
	h.dispatch(cmd(h, 0, "down"), h.started)
	up := cmd(h, 20, "up")
	h.dispatch(request{Op: "poll", Seq: up.Seq + 1, Rev: h.s.Rev}, h.started.Add(21*time.Millisecond))
	h.dispatch(up, h.started.Add(22*time.Millisecond))
	if d.pressed || len(d.log) != 2 {
		t.Fatal("release lost")
	}
}
func TestSlideNeutralAndTimeout(t *testing.T) {
	h, d := start("slides")
	h.dispatch(cmd(h, 0, "next"), h.started)
	h.dispatch(cmd(h, 345, "prev"), h.started.Add(345*time.Millisecond))
	h.dispatch(cmd(h, 490, "prev"), h.started.Add(490*time.Millisecond))
	if len(d.log) != 2 || d.log[0].Type != "next" || d.log[1].Type != "prev" {
		t.Fatal("slides rate")
	}
	for i := 500; i < 46000; i += 250 {
		q := cmd(h, i, "next")
		q.Tracking = false
		h.dispatch(q, h.started.Add(time.Duration(i)*time.Millisecond))
	}
	if h.s.Mode != "off" || len(d.log) != 2 {
		t.Fatal("idle")
	}
}
func TestPointerOverride(t *testing.T) {
	if pointerTaken(1, 1) || pointerTaken(-23, 0) || !pointerTaken(-25, 2) || !pointerTaken(22, -18) {
		t.Fatal("override threshold")
	}
}

func TestLossInvalidatesEveryPendingInput(t *testing.T) {
	for _, mode := range []string{"desktop", "slides"} {
		h, d := start(mode)
		action := "next"
		if mode == "desktop" {
			h.dispatch(cmd(h, 1, "down"), h.started.Add(time.Millisecond))
			if !d.pressed {
				t.Fatal("drag missing")
			}
			action = "click"
		}
		n := len(d.log)
		stale := cmd(h, 4, action)
		lost := cmd(h, 2, action)
		lost.Tracking = false
		h.dispatch(lost, h.started.Add(2*time.Millisecond))
		if d.pressed || h.s.Mode != "off" || h.s.Rev == stale.Rev {
			t.Fatal("loss didn't lock command stream")
		}
		stale.Seq += 20
		h.dispatch(stale, h.started.Add(4*time.Millisecond))
		if len(d.log) != n {
			t.Fatal("command accepted after loss")
		}
		armExtra(h, mode, 5, false)
		h.dispatch(stale, h.started.Add(7*time.Millisecond))
		if len(d.log) != n || h.s.Mode != mode {
			t.Fatal("old action crossed activation")
		}
		h.dispatch(cmd(h, 12, action), h.started.Add(12*time.Millisecond))
		if len(d.log) != n+1 {
			t.Fatal("fresh activation failed")
		}
	}
}
