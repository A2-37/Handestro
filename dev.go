package main

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// The checkout's web folder in place of the embedded copy. The Root refuses
// names and symbolic links that lead out of the folder.
type devSite struct{ *os.Root }

func (d *devSite) Open(name string) (fs.File, error) {
	inside, ok := strings.CutPrefix(name, "web/")
	if !ok {
		return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
	}
	return d.FS().Open(inside)
}

func openDevSite(checkout string) (*devSite, error) {
	for _, name := range []string{"go.mod", "main.go", "web/index.html"} {
		if info, err := os.Stat(filepath.Join(checkout, name)); err != nil || !info.Mode().IsRegular() {
			return nil, errors.New("--dev needs the source code. Run it from the root of a Handestro checkout.")
		}
	}
	root, err := os.OpenRoot(filepath.Join(checkout, "web"))
	if err != nil {
		return nil, err
	}
	return &devSite{root}, nil
}

// Takes --dev out of the arguments, so the launch options stay as they are.
func takeDev(args []string) ([]string, bool) {
	rest := slices.DeleteFunc(slices.Clone(args), func(arg string) bool { return arg == "--dev" })
	return rest, len(rest) < len(args)
}
