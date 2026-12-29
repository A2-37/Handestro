package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLocalLearningWithoutMicrophone(t *testing.T) {
	h := newHub(&recorder{}, "127.0.0.1:5187")
	for _, file := range []string{"/", "/classic.html", "/frame.html", "/tcn-worker.mjs", "/tcn.mjs", "/personal.mjs", "/coach.mjs", "/mind.mjs"} {
		w := httptest.NewRecorder()
		h.serve(w, httptest.NewRequest("GET", "http://"+h.host+file, nil))
		if w.Code != 200 || w.Body.Len() == 0 {
			t.Fatalf("missing asset %s", file)
		}
		policy := w.Header().Get("Permissions-Policy")
		camera := "camera=(self)"
		if file == "/frame.html" {
			camera = "camera=()"
		}
		if !strings.Contains(policy, "microphone=()") || !strings.Contains(policy, camera) {
			t.Fatalf("wrong device policy for %s: %s", file, policy)
		}
		if strings.HasSuffix(file, "js") && !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatalf("wrong module type %s", file)
		}
	}
	for _, file := range []string{"/voice.mjs", "/vendor/voice/worker.js", "/vendor/voice/pcm.js", "/vendor/voice/runtime.js", "/vendor/voice/tr03.tar.gz"} {
		w := httptest.NewRecorder()
		h.serve(w, httptest.NewRequest("GET", "http://"+h.host+file, nil))
		if w.Code != 404 {
			t.Fatalf("unnecessary speech resource present: %s", file)
		}
	}
}
