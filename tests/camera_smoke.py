"""Exercise the Documents camera UI with synthetic streams, without hardware or Go.

Run with Python and Playwright after installing Chromium, or set CHROMIUM_PATH
to an existing executable. These checks do not measure tracking performance.
"""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


WEB = Path(__file__).resolve().parents[1] / "web"

# Chromium still handles video playback, stream attachment and track shutdown.
# Only the devices and analysis workers are simulated. No real permission prompt.
DEVICES = r"""
(() => {
  const labels = {builtin:'Built-in webcam', usb:'USB CAMERA', spare:'Another webcam'};
  class Cameras extends EventTarget {
    ids = ['builtin','usb'];
    calls = [];
    tracks = [];
    scans = 0;
    anonymized = false;
    next = 'ok';
    async enumerateDevices() {
      this.scans++;
      if (this.anonymized) return [{kind:'videoinput',deviceId:'',label:''}];
      return [
        {kind:'audioinput', deviceId:'mic', label:'Microphone'},
        ...this.ids.map(deviceId => ({kind:'videoinput',deviceId,label:labels[deviceId]}))
      ];
    }
    change(ids) {
      this.ids = ids;
      this.dispatchEvent(new Event('devicechange'));
    }
    async getUserMedia(constraints) {
      this.calls.push(constraints);
      const mode = this.next;
      this.next = 'ok';
      if (mode === 'NotAllowedError') this.anonymized = true;
      if (mode === 'pending') await new Promise(resolve => {this.release = resolve});
      else if (mode !== 'ok') throw new DOMException('Simulated camera failure', mode);
      const id = constraints.video?.deviceId?.exact || this.ids[0];
      if (!this.ids.includes(id)) throw new DOMException('Unknown camera', 'NotFoundError');
      this.anonymized = false;
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(24);
      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings.bind(track);
      track.getSettings = () => ({...settings(), deviceId:id});
      Object.defineProperty(track, 'label', {value:labels[id]});
      this.tracks.push(track);
      const draw = () => {
        if (track.readyState === 'ended') return;
        ctx.fillStyle = id === 'usb' ? 'green' : 'blue';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        requestAnimationFrame(draw);
      };
      draw();
      return stream;
    }
    get live() {
      return this.tracks.filter(t => t.readyState === 'live').map(t => t.getSettings().deviceId);
    }
    get requested() {
      return this.calls.map(c => c.video?.deviceId?.exact || '');
    }
  }
  window.cameras = new Cameras();
  Object.defineProperty(navigator, 'mediaDevices', {value:window.cameras});
})();
"""

MOCKS = DEVICES + r"""
(() => {
  window.MediaStreamTrackProcessor = class { readable = {} };
  window.Worker = class {
    send(data) {
      queueMicrotask(() => {if (!this.closed) this.onmessage?.({data})});
    }
    postMessage(msg) {
      if (msg.type === 'init') this.send({type:'ready',delegate:'CPU'});
      if (msg.id) requestAnimationFrame(() => {
        this.send({id:msg.id, ts:performance.now(), bitmap:{close(){}}});
      });
      if (msg.type === 'frame') {
        this.send({type:'result',w:160,h:90,ts:msg.ts,hands:[],ms:1});
      }
      if (msg.stop) this.send({stopped:true});
    }
    terminate() { this.closed = true; }
  };
})();
"""


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

    def log_message(self, *_):
        pass


@contextmanager
def serve():
    handler = partial(Handler, directory=str(WEB))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()
            thread.join()


def options(page, *ids):
    page.wait_for_function("""expected => {
        const values = Array.from(document.querySelector('#device').options, o => o.value);
        return values.length === expected.length && expected.every(id => values.includes(id));
    }""", arg=["", *ids])


def playing(page, device):
    page.wait_for_function("""id => {
        const video = document.querySelector('#feed');
        return !video.paused && video.readyState >= 2 &&
            video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId === id &&
            cameras.live.length === 1 && cameras.live[0] === id;
    }""", arg=device)


def stopped(page):
    page.wait_for_function("""() => !cameras.live.length &&
        !document.querySelector('#feed').srcObject &&
        !document.querySelector('#camera').classList.contains('active')""")


def discovery_and_switch(page):
    page.evaluate("cameras.ids = ['builtin','usb','spare']")
    page.locator("#refreshDevices").click()
    options(page, "builtin", "usb", "spare")
    page.evaluate("cameras.change(['builtin','usb'])")
    options(page, "builtin", "usb")
    page.locator("#device").select_option("usb")
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#camera").click()
    playing(page, "usb")
    expect(page.locator("#device")).to_have_value("usb")
    page.locator("#device").select_option("builtin")
    playing(page, "builtin")
    expect(page.locator("#device")).to_have_value("builtin")
    assert page.evaluate("cameras.requested") == ["usb", "builtin"]
    assert page.evaluate("cameras.tracks[0].readyState") == "ended"
    page.keyboard.press("F8")
    stopped(page)


def saved_selection(page):
    page.locator("#device").select_option("usb")
    page.reload()
    options(page, "builtin", "usb")
    expect(page.locator("#device")).to_have_value("usb")
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#camera").click()
    playing(page, "usb")
    assert page.evaluate("cameras.requested") == ["usb"]
    page.keyboard.press("F8")
    stopped(page)


def consent_reveals_devices(page):
    page.evaluate("cameras.anonymized = true")
    page.locator("#refreshDevices").click()
    options(page)
    expect(page.locator("#deviceHint")).to_be_visible()
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#camera").click()
    playing(page, "builtin")
    options(page, "builtin", "usb")
    page.locator("#device").select_option("usb")
    playing(page, "usb")
    expect(page.locator("#device")).to_have_value("usb")
    assert page.evaluate("cameras.requested") == ["", "usb"]
    page.keyboard.press("F8")
    stopped(page)


def busy_default(page):
    page.evaluate("cameras.next = 'NotReadableError'")
    page.locator("#camera").click()
    expect(page.locator("#alert")).to_be_visible()
    stopped(page)
    assert page.evaluate("cameras.requested") == [""]
    page.locator("#device").select_option("usb")
    page.locator("#camera").click()
    playing(page, "usb")
    expect(page.locator("#alert")).to_be_hidden()
    assert page.evaluate("cameras.requested") == ["", "usb"]
    page.locator("#camera").click()
    stopped(page)


def denied(page):
    page.evaluate("cameras.next = 'NotAllowedError'")
    page.locator("#device").select_option("usb")
    page.locator("#camera").click()
    expect(page.locator("#alert")).to_be_visible()
    stopped(page)
    page.locator("#refreshDevices").click()
    assert page.evaluate("cameras.requested") == ["usb"]


def unplug(page):
    page.locator("#device").select_option("usb")
    page.locator("#camera").click()
    playing(page, "usb")
    page.evaluate("cameras.change(['builtin'])")
    stopped(page)
    page.evaluate("cameras.change(['builtin','usb'])")
    options(page, "builtin", "usb")
    stopped(page)
    assert page.evaluate("cameras.requested") == ["usb"]


def late_permission(page):
    page.evaluate("cameras.next = 'pending'")
    page.locator("#camera").click()
    page.wait_for_function("typeof cameras.release === 'function'")
    page.keyboard.press("F8")
    stopped(page)
    page.evaluate("cameras.release()")
    page.wait_for_function("cameras.tracks.length === 1 && cameras.tracks[0].readyState === 'ended'")
    stopped(page)
    assert page.evaluate("cameras.requested") == [""]


def missing_model(page):
    probes = []

    def absent(route):
        probes.append(route.request.method)
        route.fulfill(status=404, body="")

    page.route("**/models/hand_landmarker.task", absent)
    page.locator("#camera").click()
    expect(page.locator("#alert")).to_contain_text("node scripts/setup.mjs")
    assert probes == ["HEAD"]
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#language").select_option("tr")
    expect(page.locator("#alert")).to_contain_text("El takibi dosyaları eksik")


def exercise(browser, origin, case):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(8000)
    page.add_init_script(MOCKS)
    page.route("**/models/hand_landmarker.task", lambda route: route.fulfill(
        status=200, headers={"content-length": "12345"}))
    try:
        page.goto(origin)
        expect(page.locator("#device")).to_be_visible()
        options(page, "builtin", "usb")
        expect(page.locator("#device")).to_have_value("")
        assert page.evaluate("cameras.calls.length") == 0
        case(page)
        # A language change replaces the pose icons. Finish their reads before
        # closing the tab, and catch a missing illustration as a test failure.
        page.evaluate("Promise.all([...document.images].map(image => image.decode()))")
        assert page.evaluate("cameras.calls.every(c => c.audio === false)")
        assert not errors, errors
        print("PASS", case.__name__)
    except Exception:
        print("FAIL", case.__name__, errors)
        print(page.evaluate("""() => ({
            requested: cameras.requested, live: cameras.live, scans: cameras.scans,
            options: Array.from(document.querySelector('#device').options, o => o.value),
            alert: document.querySelector('#alert').textContent.trim()
        })"""))
        raise
    finally:
        page.close()


if __name__ == "__main__":
    with serve() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            for case in (discovery_and_switch, saved_selection, consent_reveals_devices,
                         busy_default, denied, unplug, late_permission, missing_model):
                exercise(browser, origin, case)
        finally:
            browser.close()
