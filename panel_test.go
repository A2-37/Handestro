package main

import (
	"testing"
	"time"
)

func TestTrayReleaseAndQuit(t *testing.T) {
	for _, op := range []string{"pause", "quit"} {
		h, d := start("desktop")
		h.dispatch(cmd(h, 0, "down"), h.started)
		if !d.pressed {
			t.Fatal("drag did not start")
		}
		old := cmd(h, 50, "move")
		h.panelCommand(op)
		h.dispatch(old, h.started.Add(50*time.Millisecond))
		if d.pressed || len(d.log) != 1 || h.s.Mode != "off" || (op == "quit") != h.quitting {
			t.Fatal("tray failed to end drag or invalidate old gesture", op)
		}
	}
}

func TestTrayCannotSendOrAuthorizeInput(t *testing.T) {
	d := &recorder{}
	h := newHub(d, "127.0.0.1:5187")
	for _, op := range []string{"arm", "prepare", "back", "click", "frame", "down", "up", "navigation", "hello", ""} {
		h.panelCommand(op)
	}
	if h.s.Mode != "off" || len(d.log) != 0 || h.s.Rev != 1 || h.quitting {
		t.Fatal("unrecognized command had an effect")
	}
}
