package main

import (
	"math"
	"slices"
	"testing"
	"time"
)

func testScreens() displayLayout {
	return displayLayout{
		{1, winRect{0, 0, 1920, 1080}, true},
		{2, winRect{-1280, 0, 0, 720}, false},
		{3, winRect{0, -1920, 1080, 0}, false},
	}
}

func TestDisplayChoicesKeepExistingIndices(t *testing.T) {
	layout := testScreens()
	want := []Monitor{
		{Name: "Ana ekran", Width: 1920, Height: 1080, Primary: true},
		{Name: "Ekran 2", Width: 1280, Height: 720},
		{Name: "Ekran 3", Width: 1080, Height: 1920},
		{Name: "Tüm ekranlar", Width: 3200, Height: 3000, Combined: true},
	}
	if got := layout.choices(); !slices.Equal(got, want) {
		t.Fatal(got)
	}
	if got := layout[:1].choices(); !slices.Equal(got, want[:1]) {
		t.Fatal(got)
	}
	if got := layout[:0].choices(); len(got) != 0 {
		t.Fatal(got)
	}
	layout[1].rect.T = 720
	if len(layout.choices()) > 0 {
		t.Fatal("invalid monitor dimensions")
	}
}

func TestDisplayCoordinatesAndGaps(t *testing.T) {
	layout := testScreens()
	for _, tc := range []struct {
		screen int
		x, y   float64
		want   winPoint
	}{
		{0, .5, .5, winPoint{960, 540}},
		{1, 0, 0, winPoint{-1280, 0}},
		{1, 1, 1, winPoint{-1, 719}},
		{2, .5, 0, winPoint{540, -1920}},
		{2, 1, 1, winPoint{1079, -1}},
		{3, 1, 1, winPoint{1919, 1079}},
		{3, 0, 0, winPoint{0, -1920}},    // Above the left display
		{3, 0, 1, winPoint{-1280, 719}},  // Below the left display
		{3, 1, 0, winPoint{1079, -1920}}, // Right of the top display
		{3, 1279.0 / 3199, 1920.0 / 2999, winPoint{-1, 0}},
		{3, 1280.0 / 3199, 1920.0 / 2999, winPoint{0, 0}},
		{3, .5, .5, winPoint{320, -420}},
	} {
		got, valid := layout.target(tc.screen, tc.x, tc.y)
		if !valid || got != tc.want {
			t.Fatalf("screen %d at %v,%v got %v, %t want %v", tc.screen, tc.x, tc.y, got, valid, tc.want)
		}
	}
	for i := 0; i <= 100; i++ {
		for j := 0; j <= 100; j++ {
			p, ok := layout.target(len(layout), float64(i)/100, float64(j)/100)
			if !ok || !slices.ContainsFunc(layout, func(d winDisplay) bool {
				r := d.rect
				return p.X >= r.L && p.X < r.R && p.Y >= r.T && p.Y < r.B
			}) {
				t.Fatalf("unreachable monitor pixel %v", p)
			}
		}
	}
}

func TestDisplayRejectsInvalidSelection(t *testing.T) {
	layout := testScreens()
	for _, n := range []int{-1, 4, 7} {
		if _, ok := layout.target(n, .5, .5); ok {
			t.Fatal(n)
		}
	}
	for _, n := range []int{0, 1} {
		if _, ok := layout[:n].target(n, .5, .5); ok {
			t.Fatal(n)
		}
	}
	for _, x := range []float64{-1, 1.01, math.Inf(1), math.NaN()} {
		if _, ok := layout.target(3, x, .5); ok {
			t.Fatal(x)
		}
		if _, ok := layout.target(3, .5, x); ok {
			t.Fatal(x)
		}
	}
}

type multiRecorder struct {
	recorder
	target int
}

func (r *multiRecorder) Monitors() []Monitor { return testScreens().choices() }
func (r *multiRecorder) Apply(e Event, screen int) error {
	r.target = screen
	return r.recorder.Apply(e, screen)
}

func TestDisplaySelectionBoundToArming(t *testing.T) {
	for _, index := range []int{0, 1, 2, 3, 4, -1} {
		d := &multiRecorder{}
		h := newHub(d, "127.0.0.1:5187")
		h.dispatch(request{Op: "arm", Seq: 1, Rev: h.s.Rev, Mode: "desktop", Screen: index}, h.started)
		if index < 0 || index > 3 {
			if h.s.Mode != "off" {
				t.Fatal(index)
			}
			continue
		}
		q := cmd(h, 20, "move")
		q.Screen = (index + 1) % 4 // frames cannot redirect the armed destination
		h.dispatch(q, h.started.Add(20*time.Millisecond))
		if d.target != index || len(d.log) != 1 {
			t.Fatal(index, d.target)
		}
	}
}
