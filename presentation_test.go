package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPresentationIsolation(t *testing.T) {
	h := newHub(&recorder{}, "127.0.0.1:5187")
	for _, tc := range []struct {
		url           string
		authenticated bool
		status        int
	}{
		{"/sunum/deck-1", false, 404}, {"/sunum/deck-2", false, 404},
		{"/sunum/deck-1", true, 404}, {"/sunum/deck-2", true, 404},
		{"/sunum/other", true, 404}, {"/sunumlar/deck-1.html", true, 404},
		{"/frame.html", false, 200}, {"/", false, 200},
	} {
		r := httptest.NewRequest("GET", "http://"+h.host+tc.url, nil)
		if tc.authenticated {
			r.Header.Set("X-ElPilot", h.secret)
		}
		w := httptest.NewRecorder()
		h.serve(w, r)
		if w.Code != tc.status {
			t.Fatalf("%s: %d", tc.url, w.Code)
		}
		csp := w.Header().Get("Content-Security-Policy")
		if tc.url == "/frame.html" {
			if !strings.Contains(csp, "sandbox allow-scripts;") || strings.Contains(csp, "allow-same-origin") ||
				!strings.Contains(csp, "connect-src 'none'") || !strings.Contains(w.Header().Get("Permissions-Policy"), "camera=()") {
				t.Fatal("viewer did not stay isolated")
			}
		} else if !strings.Contains(csp, "frame-ancestors 'none'") {
			t.Fatal("unexpected frame exception")
		}

		if strings.Contains(w.Body.String(), h.secret) {
			t.Fatal("session included in document")
		}
	}
}
