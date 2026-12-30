package main

// Explicit, opt-in browser test harness with an in-memory driver only.
// No Windows input or global keys. Not linked into Handestro.exe.
import (
	"fmt"
	"net"
	"net/http"
	"os"
	"testing"
	"time"
)

func TestViewerPreview(t *testing.T) {
	if os.Getenv("ELPILOT_PREVIEW") != "local" {
		t.Skip("manual preview")
	}
	address := "127.0.0.1:0"
	if os.Getenv("ELPILOT_TEST_PANEL") == "local" {
		address = "127.0.0.1:5187"
	}
	ln, err := net.Listen("tcp4", address)
	if err != nil {
		t.Fatal(err)
	}
	d := &recorder{}
	h := newHub(d, ln.Addr().String())
	h.s.Preview = true
	srv := &http.Server{Handler: http.HandlerFunc(h.serve), ReadHeaderTimeout: time.Second * 3, IdleTimeout: time.Second * 30}
	go srv.Serve(ln)
	defer srv.Close()
	fmt.Printf("PREVIEW http://%s/#%s\n", h.host, h.secret)
	ticker := time.NewTicker(20 * time.Millisecond)
	defer ticker.Stop()
	for now := range ticker.C {
		if h.watch(now) {
			fmt.Printf("Recorded %d simulated inputs\n", len(d.log))
			return
		}
	}
}
