//go:build !windows

package main

import (
	"fmt"
	"os"
)

const preview = true

type native struct{}

func (n *native) Init() error { return nil }
func (n *native) Monitors() []Monitor {
	return []Monitor{{Name: "Ana ekran", Width: 1920, Height: 1080, Primary: true}}
}
func (n *native) Apply(e Event, screen int) error {
	fmt.Printf("%s %.3f %.3f %d\n", e.Type, e.X, e.Y, e.Delta)
	return nil
}
func (n *native) Release()            {}
func (n *native) Hotkey() string      { return "" }
func launch(url string, _ *hub) error { fmt.Println(url); return nil }
func alert(s string)                  { fmt.Fprintln(os.Stderr, s) }
