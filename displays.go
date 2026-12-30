package main

import (
	"fmt"
	"math"
)

// Windows supplies physical pixels with exclusive right/bottom edges. Keep
// these types ABI-compatible with POINT and RECT, including negative origins.
type winPoint struct{ X, Y int32 }
type winRect struct{ L, T, R, B int32 }
type winDisplay struct {
	handle  uintptr
	rect    winRect
	primary bool
}
type displayLayout []winDisplay

func (layout displayLayout) bounds() winRect {
	r := layout[0].rect
	for _, d := range layout[1:] {
		r.L, r.T = min(r.L, d.rect.L), min(r.T, d.rect.T)
		r.R, r.B = max(r.R, d.rect.R), max(r.B, d.rect.B)
	}
	return r
}

// The virtual desktop is an extra choice. Index zero and the physical
// monitor indices retain their original meaning.
func (layout displayLayout) choices() []Monitor {
	var list []Monitor
	add := func(name string, r winRect) {
		list = append(list, Monitor{Name: name, Width: int(r.R) - int(r.L), Height: int(r.B) - int(r.T)})
	}
	for i, d := range layout {
		if d.rect.L >= d.rect.R || d.rect.T >= d.rect.B {
			return nil
		}
		name := fmt.Sprintf("Ekran %d", i+1)
		if d.primary {
			name = "Ana ekran"
		}
		add(name, d.rect)
		list[len(list)-1].Primary = d.primary
	}
	if len(layout) > 1 {
		add("Tüm ekranlar", layout.bounds())
		list[len(list)-1].Combined = true
	}
	return list
}

// Never ask SetCursorPos to resolve a gap. Uneven, staggered or portrait
// monitor layouts can have holes. Choose the closest visible pixel, using
// the primary-first monitor order as a deterministic tiebreaker.
func (layout displayLayout) target(screen int, x, y float64) (winPoint, bool) {
	all := len(layout) > 1 && screen == len(layout)
	if !unit(x) || !unit(y) || screen < 0 || (!all && screen >= len(layout)) {
		return winPoint{}, false
	}
	if !all {
		layout = layout[screen : screen+1]
	}
	r := layout.bounds()
	p := winPoint{
		int32(float64(r.L) + math.Round(x*(float64(r.R)-float64(r.L)-1))),
		int32(float64(r.T) + math.Round(y*(float64(r.B)-float64(r.T)-1))),
	}
	if !all {
		return p, true
	}
	var best winPoint
	distance := math.Inf(1)
	for _, d := range layout {
		r := d.rect
		q := winPoint{min(max(p.X, r.L), r.R-1), min(max(p.Y, r.T), r.B-1)}
		if p == q {
			return p, true
		}
		dx, dy := float64(p.X)-float64(q.X), float64(p.Y)-float64(q.Y)
		if diff := dx*dx + dy*dy; diff < distance {
			distance, best = diff, q
		}
	}
	return best, true
}
