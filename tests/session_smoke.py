"""Run through TestBrowserSession. Never log the private launch URL."""
import os
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright
from camera_smoke import DEVICES


def exercise(browser, url):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.set_default_timeout(12000)
    # Use synthetic pixels with the real tracking and capture workers.
    page.add_init_script(DEVICES)
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def log_response(response):
        if response.url.endswith("/api"):
            requests.append(response.request.post_data_json["op"])

    page.on("response", log_response)
    page.goto(url)
    expect(page.locator("#pages")).to_have_text("1 / 3")
    expect(page.locator("#desktopPanel")).to_be_visible()
    assert page.evaluate("!location.hash && Boolean(sessionStorage.getItem('elp'))")
    page.locator("#camera").click()
    expect(page.locator("#fps")).to_contain_text("fps", timeout=40000)
    assert page.evaluate("cameras.live.length") == 1
    page.reload()
    expect(page.locator("#pages")).to_have_text("1 / 3")
    assert page.evaluate("cameras.calls.length") == 0
    # Stay past the server's close deadline after reconnecting.
    page.wait_for_timeout(4300)
    expect(page.locator("#desktopPanel")).to_be_enabled()
    print("PASS real hand model with synthetic frames, Documents reload and reconnect")
    for language, desktop, slides in [("en", "Desktop control", "Slide control"),
                                      ("tr", "Masaüstü kontrolü", "Sunum kontrolü"),
                                      ("de", "Desktop control", "Slide control")]:
        expect(page.locator("#pages")).to_have_text("1 / 3")
        page.locator("#language").select_option(language)
        expect(page.locator("html")).to_have_attribute("lang", language)
        page.locator("#desktopPanel").click()
        expect(page.locator("#desktop")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#headline")).to_have_text(desktop)
        expect(page.locator("html")).to_have_attribute("lang", "tr" if language == "tr" else "en")
        expect(page.locator("#settingsOpen")).to_have_attribute("aria-label", "Ayarlar" if language == "tr" else "Settings")
        if language == "en":
            expect(page.locator("#dwellText")).to_have_text("Dwell click · 1.2 s")
            page.locator("#settingsOpen").click()
            expect(page.locator("#areaPresets legend")).to_have_text("Movement area presets")
            expect(page.locator("#screen")).to_contain_text("Display 1")
            page.keyboard.press("Escape")
            page.route("**/models/hand_landmarker.task", lambda route: route.fulfill(status=404, body=""))
            page.locator("#camera").click()
            expect(page.locator("#alert")).to_contain_text("Hand tracking files are missing")
            expect(page.locator("#alert")).to_contain_text("node scripts/setup.mjs")
            assert page.evaluate("cameras.calls.length") == 0
            page.unroute("**/models/hand_landmarker.task")
        for panel, title in [("desktop", desktop), ("slides", slides)]:
            if panel == "slides":
                page.locator("#slides").click()
            expect(page.locator("#" + panel)).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#headline")).to_have_text(title)
            page.reload()
            expect(page.locator("#" + panel)).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#headline")).to_have_text(title)
            expect(page.locator("#startControl")).to_be_enabled()
            if panel == "slides" and language in ("en", "tr"):
                path = "**/models/pose_landmarker_lite.task"
                page.route(path, lambda route: route.fulfill(status=404, body=""))
                page.locator("#camera").click()
                expected = "Body tracking files are missing" if language == "en" else "Gövde takibi dosyaları eksik"
                expect(page.locator("#alert")).to_contain_text(expected)
                page.unroute(path)
            assert page.evaluate("cameras.calls.length") == 0
            if os.getenv("HANDESTRO_SCREENSHOTS") and language != "de":
                page.screenshot(path=Path(os.environ["HANDESTRO_SCREENSHOTS"]) / f"{panel}-{language}.png")
            assert "arm" not in requests and "quit" not in requests
        page.locator("#documents").click()
        expect(page.locator("#language")).to_have_value(language)
        print("PASS", language, "panels and reload without camera or input")
    assert not errors, errors
    assert requests.count("hello") >= 10
    page.locator("#slidesPanel").click()
    expect(page.locator("#headline")).to_have_text("Slide control")
    with page.expect_request(lambda req: req.url.endswith("/api") and req.post_data_json["op"] == "quit"):
        page.locator("#exit").click()
    print("PASS explicit quit")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            exercise(browser, sys.stdin.read().strip())
        finally:
            browser.close()
