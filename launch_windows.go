package main

import (
	"bufio"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

const preview = false

func alert(s string) {
	p, _ := syscall.UTF16PtrFromString(s)
	t, _ := syscall.UTF16PtrFromString("Handestro")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(t)), 0x10)
}

// The desktop child receives the loopback session through an inherited
// pipe. It can request only pause/quit. EOF closes both ends of a session.
func launch(url string, h *hub) error {
	if len(os.Args) == 2 && (os.Args[1] == "--klasik" || os.Args[1] == "--browser") {
		return launchClassic(url)
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	panel := filepath.Join(filepath.Dir(exe), "Panel", "Handestro.Panel.exe")
	if _, err := os.Stat(panel); os.IsNotExist(err) {
		return launchClassic(url)
	}
	cmd := exec.Command(panel)
	cmd.Dir = filepath.Dir(panel)
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		in.Close()
		return err
	}
	if err = cmd.Start(); err != nil {
		in.Close()
		out.Close()
		return errors.New("Panel açılamadı. ZIP’in tamamını bir klasöre çıkarıp Handestro.exe ile başlat. Tarayıcı sürümü için Handestro.exe --browser komutunu çalıştır.")
	}
	if _, err = io.WriteString(in, url+"\n"); err != nil {
		in.Close()
		out.Close()
		go cmd.Wait()
		return errors.New("Masaüstü paneli başlatılamadı.")
	}
	go func() {
		defer in.Close()
		messages := bufio.NewScanner(out)
		for messages.Scan() {
			h.panelCommand(messages.Text())
		}
		h.panelCommand("quit")
		cmd.Wait()
	}()
	return nil
}

// Keep the existing browser profile so upgrades retain user settings and training data.
func launchClassic(url string) error {
	home, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	for _, app := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
		for _, root := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			dir := os.Getenv(root)
			if !filepath.IsAbs(dir) {
				continue
			}
			exe := filepath.Join(dir, app)
			if fi, err := os.Stat(exe); err != nil || fi.IsDir() {
				continue
			}
			cmd := exec.Command(exe, "--user-data-dir="+filepath.Join(home, "ElPilot", filepath.Base(exe)), "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion", "--window-size=1180,850", "--app="+url)
			if err := cmd.Start(); err == nil {
				cmd.Process.Release()
				return nil
			}
		}
	}
	return errors.New("Microsoft Edge or Google Chrome is required. Check your browser installation.")
}
