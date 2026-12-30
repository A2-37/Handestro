//go:build windows && (amd64 || arm64)

package main

import (
	"errors"
	"slices"
	"sort"
	"strings"
	"syscall"
	"unsafe"
)

// Win32 calls are serialized by the session controller. No keyboard hooks,
// accessibility privileges, elevated helper, background service or raw key API.
var (
	winUser       = syscall.NewLazyDLL("user32.dll")
	winDPI        = winUser.NewProc("SetProcessDpiAwarenessContext")
	winLegacyDPI  = winUser.NewProc("SetProcessDPIAware")
	winEnum       = winUser.NewProc("EnumDisplayMonitors")
	winGetMonitor = winUser.NewProc("GetMonitorInfoW")
	winKeyState   = winUser.NewProc("GetAsyncKeyState")
	winSetCursor  = winUser.NewProc("SetCursorPos")
	winGetCursor  = winUser.NewProc("GetCursorPos")
	winSend       = winUser.NewProc("SendInput")
	winForeground = winUser.NewProc("GetForegroundWindow")
	winShell      = winUser.NewProc("GetShellWindow")
	winDesktop    = winUser.NewProc("GetDesktopWindow")
	winValid      = winUser.NewProc("IsWindow")
	winVisible    = winUser.NewProc("IsWindowVisible")
	winIconic     = winUser.NewProc("IsIconic")
	winZoomed     = winUser.NewProc("IsZoomed")
	winClass      = winUser.NewProc("GetClassNameW")
	winStyle      = winUser.NewProc("GetWindowLongW")
	winShowAsync  = winUser.NewProc("ShowWindowAsync")
	winEnumFn     = syscall.NewCallback(collectDisplay)
)

type winMonitorInfo struct {
	Size       uint32
	Rect, Work winRect
	Flags      uint32
}

// 64-bit INPUT. Its 32-byte union begins at offset 8. For a keyboard
// packet A holds wVk in its low word, wScan=0, and B holds dwFlags.
type winPacket struct {
	Kind, Padding                          uint32
	A, B, Data, MouseFlags, Time, Reserved uint32
	Extra                                  uintptr
}

type native struct {
	displays     displayLayout
	pending      winPacket // only up packets for inputs that we sent
	pendingAfter winPacket // modifier released after Tab in a partial Win+Tab
	holding      bool
	f8, f10      bool
	lastPosition winPoint
	positioned   bool
}

func (n *native) Init() error {
	// Prefer per-monitor V2, then V1 for earlier Windows 10 builds.
	var aware uintptr
	if winDPI.Find() == nil {
		aware, _, _ = winDPI.Call(^uintptr(3))
		if aware == 0 {
			aware, _, _ = winDPI.Call(^uintptr(2))
		}
	}
	if aware == 0 {
		winLegacyDPI.Call()
	}
	if len(n.Monitors()) == 0 {
		return errors.New("Windows ekran bilgisi alınamadı")
	}
	return nil
}

func winInfo(h uintptr) (winDisplay, bool) {
	var info winMonitorInfo
	info.Size = uint32(unsafe.Sizeof(info))
	ok, _, _ := winGetMonitor.Call(h, uintptr(unsafe.Pointer(&info)))
	r := info.Rect
	return winDisplay{h, r, info.Flags&1 != 0}, ok != 0 && r.R > r.L && r.B > r.T
}

// EnumDisplayMonitors does not retain the caller's LPARAM after it returns.
// Allocate a single callback trampoline, even if display lists are refreshed.
func collectDisplay(h, _ uintptr, _ *winRect, out *[]winDisplay) uintptr {
	if d, ok := winInfo(h); ok {
		*out = append(*out, d)
	}
	return 1
}

func currentDisplays() displayLayout {
	var screens []winDisplay
	ok, _, _ := winEnum.Call(0, 0, winEnumFn, uintptr(unsafe.Pointer(&screens)))
	if ok == 0 || len(screens) == 0 {
		return nil
	}
	sort.SliceStable(screens, func(i, j int) bool {
		a, b := screens[i], screens[j]
		if a.primary != b.primary {
			return a.primary
		}
		if a.rect.L != b.rect.L {
			return a.rect.L < b.rect.L
		}
		if a.rect.T != b.rect.T {
			return a.rect.T < b.rect.T
		}
		return a.handle < b.handle
	})
	if !screens[0].primary {
		return nil
	}
	return screens
}

func (n *native) Monitors() []Monitor {
	n.displays = currentDisplays()
	return n.displays.choices()
}

func winPressed(vk uintptr) bool {
	state, _, _ := winKeyState.Call(vk)
	return state&0x8000 != 0
}

func (n *native) Hotkey() string {
	// Keep retrying an interrupted release while paused, even after the browser sleeps.
	if !n.holding && n.pending != (winPacket{}) {
		n.Release()
	}
	f8, f10 := winPressed(0x77), winPressed(0x79)
	old8, old10 := n.f8, n.f10
	n.f8, n.f10 = f8, f10
	if f10 && !old10 {
		return "quit"
	}
	if f8 && !old8 {
		return "pause"
	}
	return ""
}

// A failed button-up (for example, on desktop lock) stays pending. Retry
// on the next watchdog tick or command, never start a second drag over it.
func (n *native) Release() {
	n.positioned = false
	n.holding = false
	for n.pending != (winPacket{}) && winSubmit(n.pending) == 1 {
		n.pending, n.pendingAfter = n.pendingAfter, winPacket{}
	}
}

func winSubmit(p ...winPacket) int {
	count, _, _ := winSend.Call(uintptr(len(p)), uintptr(unsafe.Pointer(&p[0])), unsafe.Sizeof(p[0]))
	return int(count)
}

var errWinSend = errors.New("Windows komutu uygulayamadı. Normal yetkili bir pencereye geçin")

func (n *native) pair(first, last winPacket) error {
	count := winSubmit(first, last)
	if count == 2 {
		return nil
	}
	if count == 1 {
		n.pending = last
		n.Release()
	}
	return errWinSend
}

// Send each chord in a single SendInput call. If Windows inserts a prefix,
// only release keys already pressed by this call. Release retries on the
// watchdog when the desktop is temporarily unavailable.
func (n *native) shortcut(e Event) error {
	var packets []winPacket
	switch e.Type {
	case "zoom":
		if e.Delta != -1 && e.Delta != 1 {
			return errors.New("Yakınlaştırma adımı geçersiz")
		}
		packets = []winPacket{
			{Kind: 1, A: 0x11}, // Ctrl
			{MouseFlags: 0x0800, Data: uint32(120 * e.Delta)},
			{Kind: 1, A: 0x11, B: 2},
		}
	case "taskview":
		if winPressed(0x09) {
			return errors.New("Tab tuşu basılı")
		}
		packets = []winPacket{
			{Kind: 1, A: 0x5b, B: 1}, // Left Windows, extended
			{Kind: 1, A: 0x09},
			{Kind: 1, A: 0x09, B: 2},
			{Kind: 1, A: 0x5b, B: 3},
		}
	default:
		return errors.New("Desteklenmeyen kısayol")
	}
	count := winSubmit(packets...)
	if count == len(packets) {
		return nil
	}
	if count > 0 {
		n.pending = packets[len(packets)-1]
		if e.Type == "taskview" && count == 2 {
			n.pendingAfter = n.pending
			n.pending = packets[2]
		}
		n.Release()
	}
	return errWinSend
}

// Operate on the current ordinary application window only. The client
// cannot specify a handle, program name or an arbitrary window message.
func changeForeground(action string) error {
	blocked := errors.New("Ön planda uygun bir uygulama penceresi bulunamadı")
	h, _, _ := winForeground.Call()
	desktop, _, _ := winDesktop.Call()
	shell, _, _ := winShell.Call()
	if h == 0 || h == desktop || h == shell {
		return blocked
	}
	valid, _, _ := winValid.Call(h)
	visible, _, _ := winVisible.Call(h)
	iconic, _, _ := winIconic.Call(h)
	if valid == 0 || visible == 0 || iconic != 0 {
		return blocked
	}
	var class [256]uint16
	length, _, _ := winClass.Call(h, uintptr(unsafe.Pointer(&class[0])), uintptr(len(class)))
	if length == 0 {
		return blocked
	}
	switch strings.ToLower(syscall.UTF16ToString(class[:])) {
	case "progman", "workerw", "shell_traywnd", "shell_secondarytraywnd", "notifyiconoverflowwindow", "multitaskingviewframe", "windows.ui.core.corewindow", "#32768":
		return blocked
	}
	// GWL_STYLE=-16. Exclude disabled/child and non-resizable shell surfaces.
	style, _, _ := winStyle.Call(h, ^uintptr(15))
	const child = 0x40000000
	const disabled = 0x08000000
	const sysMenu = 0x00080000
	const minimizeBox = 0x00020000
	const maximizeBox = 0x00010000
	if style&(child|disabled) != 0 || style&sysMenu == 0 {
		return blocked
	}
	var show uintptr
	switch action {
	case "minimize":
		if style&minimizeBox == 0 {
			return blocked
		}
		show = 6 // SW_MINIMIZE
	case "maximize":
		if style&maximizeBox == 0 {
			return blocked
		}
		zoomed, _, _ := winZoomed.Call(h)
		show = 3 // SW_MAXIMIZE
		if zoomed != 0 {
			show = 9
		} // SW_RESTORE
	default:
		return blocked
	}
	if current, _, _ := winForeground.Call(); current != h {
		return blocked
	}
	if ok, _, _ := winShowAsync.Call(h, show); ok == 0 {
		return errWinSend
	}
	return nil
}

func (n *native) place(x, y float64, screen int, confirm bool) error {
	dest, valid := n.displays.target(screen, x, y)
	if !valid {
		return errors.New("Ekran veya imleç konumu geçersiz")
	}
	// In combined mode validate the entire topology, not just whichever
	// screen happens to contain this pixel. Never remap a pending click.
	var unchanged bool
	if screen == len(n.displays) {
		unchanged = slices.Equal(currentDisplays(), n.displays)
	} else {
		d := n.displays[screen]
		cur, ok := winInfo(d.handle)
		unchanged = ok && cur == d
	}
	if !unchanged {
		return errors.New("Ekran düzeni değişti. Handestro’yu kapatıp yeniden açın")
	}
	ok, _, _ := winSetCursor.Call(uintptr(dest.X), uintptr(dest.Y))
	if ok == 0 {
		return errWinSend
	}
	n.positioned = true
	n.lastPosition = dest
	if confirm {
		// Avoid clicking a different target if a foreground app clips the pointer.
		var actual winPoint
		ok, _, _ = winGetCursor.Call(uintptr(unsafe.Pointer(&actual)))
		if ok == 0 || actual != dest {
			return errors.New("İmleç hedefe ulaşamadı")
		}
	}
	return nil
}

func (n *native) Apply(e Event, screen int) (err error) {
	defer func() {
		if err != nil {
			n.Release()
		}
	}()
	if e.Type == "up" || (!n.holding && n.pending != (winPacket{})) {
		n.Release()
		if n.pending != (winPacket{}) {
			return errWinSend
		}
		if e.Type == "up" {
			return nil
		}
	}
	// Let a deliberate physical pointer movement take priority. No global hook.
	if n.positioned {
		var current winPoint
		ok, _, _ := winGetCursor.Call(uintptr(unsafe.Pointer(&current)))
		if ok == 0 {
			return errWinSend
		}
		if pointerTaken(int(current.X-n.lastPosition.X), int(current.Y-n.lastPosition.Y)) {
			return errors.New("Fare hareket etti. El kontrolü duraklatıldı.")
		}
	}
	// Avoid Ctrl-click, Alt+Left, Win+Arrow and moving real mouse drags.
	for _, vk := range [...]uintptr{0x10, 0x11, 0x12, 0x5b, 0x5c, 2, 4, 5, 6, 1} {
		if vk == 1 && n.holding {
			continue
		}
		if winPressed(vk) {
			return errors.New("Klavye veya fare kullanılıyor. El kontrolü durdu")
		}
	}
	if n.holding && e.Type != "move" {
		return errors.New("Sürükleme sırasında başka komut alınamaz")
	}
	switch e.Type {
	case "zoom", "taskview":
		return n.shortcut(e)
	case "minimize", "maximize":
		return changeForeground(e.Type)
	case "move", "click", "right", "down":
		if err = n.place(e.X, e.Y, screen, e.Type != "move"); err != nil {
			return err
		}
		switch e.Type {
		case "move":
			return nil
		case "right":
			return n.pair(winPacket{MouseFlags: 8}, winPacket{MouseFlags: 16})
		case "click":
			return n.pair(winPacket{MouseFlags: 2}, winPacket{MouseFlags: 4})
		case "down":
			if winSubmit(winPacket{MouseFlags: 2}) != 1 {
				return errWinSend
			}
			n.pending = winPacket{MouseFlags: 4}
			n.holding = true
			return nil
		}
	case "wheel":
		if e.Delta == 0 || e.Delta < -3 || e.Delta > 3 {
			return errors.New("Kaydırma adımı geçersiz")
		}
		if winSubmit(winPacket{MouseFlags: 0x0800, Data: uint32(120 * e.Delta)}) != 1 {
			return errWinSend
		}
		return nil
	case "forward", "back":
		// Dedicated browser virtual keys. No modifier and no general key API.
		foreground, _, _ := winForeground.Call()
		if foreground == 0 {
			return errors.New("Ön planda uygulama bulunamadı")
		}
		vk := uint32(0xA7) // VK_BROWSER_FORWARD
		if e.Type == "back" {
			vk = 0xA6 // VK_BROWSER_BACK
		}
		if winPressed(0xA6) || winPressed(0xA7) {
			return errors.New("Gezinme tuşu basılı")
		}
		if current, _, _ := winForeground.Call(); current != foreground {
			return errors.New("Ön plandaki pencere değişti")
		}
		return n.pair(winPacket{Kind: 1, A: vk, B: 1}, winPacket{Kind: 1, A: vk, B: 3})
	case "next", "prev":
		foreground, _, _ := winForeground.Call()
		if foreground == 0 {
			return errors.New("Ön planda sunum penceresi bulunamadı")
		}
		// Arrows carry KEYEVENTF_EXTENDEDKEY.
		var vk, flags uint32 = 0x27, 1
		if e.Type == "prev" {
			vk = 0x25
		}
		if winPressed(uintptr(vk)) {
			return errors.New("Sunum tuşu basılı")
		}
		return n.pair(winPacket{Kind: 1, A: vk, B: flags}, winPacket{Kind: 1, A: vk, B: flags | 2})
	}
	return errors.New("Desteklenmeyen el komutu")
}
