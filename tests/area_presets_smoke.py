"""Exercise classic settings with generated movement areas and simulated cameras.

Run with Python Playwright and Chromium, or set CHROMIUM_PATH. No actual
webcam, desktop driver or user calibration is used.
"""
import os
from playwright.sync_api import expect, sync_playwright
from camera_smoke import MOCKS, serve, options

A = {"x0": .1, "y0": .2, "x1": .6, "y1": .7}
B = {"x0": .2, "y0": .3, "x1": .8, "y1": .9}


def exercise(browser, origin):
    page = browser.new_page()
    errors, ops = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(MOCKS)
    page.add_init_script("localStorage.setItem('ep15.language', JSON.stringify('tr'))")

    def api(route):
        request = route.request.post_data_json
        ops.append(request["op"])
        route.fulfill(json={"mode": "off", "rev": 1, "ticket": 0,
                            "reason": "", "screens": [
                                {"name": "Mock", "width": 800, "height": 600}]})

    page.route("**/api", api)

    def open_settings(areas=None):
        page.goto(origin + "classic.html")
        if areas is not None:
            page.evaluate("""areas => localStorage.setItem('settings.v14',
                JSON.stringify({...JSON.parse(localStorage.getItem('settings.v14') || '{}'), ...areas}))""", areas)
            page.reload()
        page.locator("#settingsOpen").click()
        expect(page.locator("#areaPresets")).to_be_visible()
        options(page, "builtin", "usb")

    def apply():
        start = len(ops)
        page.locator("#presetApply").click()
        expect(page.locator("#presetStatus")).to_have_text("Hareket alanı uygulandı.")
        assert set(ops[start:]) <= {"poll"}, ops[start:]

    def stored():
        return page.evaluate("JSON.parse(localStorage.getItem('settings.v14'))")

    try:
        open_settings({"zone": A, "zoomZone": B})
        page.locator("#presetName").fill("Laptop")
        page.locator("#presetSave").click()
        expect(page.locator("#presetSelect")).to_have_value("Laptop")

        open_settings({"zone": B, "zoomZone": A})
        page.locator("#presetName").fill("Lectern")
        page.locator("#presetSave").click()
        expect(page.locator("#presetSelect")).to_have_value("Lectern")

        open_settings()
        page.locator("#presetSelect").select_option("Laptop")
        apply()
        assert stored()["zone"] == A and stored()["zoomZone"] == B
        page.locator("#presetSelect").select_option("Lectern")
        apply()
        assert stored()["zone"] == B and stored()["zoomZone"] == A

        page.locator("#presetName").fill("Lectern renamed")
        page.locator("#presetRename").click()
        expect(page.locator("#presetSelect")).to_have_value("Lectern renamed")
        page.locator("#presetDelete").click()
        expect(page.locator("#presetSelect")).to_have_value("")
        open_settings({"zone": B, "zoomZone": None})
        page.locator("#presetName").fill("Without zoom")
        page.locator("#presetSave").click()
        page.locator("#presetSelect").select_option("Laptop")
        apply()
        page.locator("#presetSelect").select_option("Without zoom")
        apply()
        assert stored()["zone"] == B and "zoomZone" not in stored()

        assert page.evaluate("cameras.calls.length") == 0
        assert set(ops) <= {"hello", "poll", "quit"}, ops
        assert not errors, errors
        print("PASS two movement presets, reload, missing zoom, rename/delete, no camera or input")
    finally:
        page.close()


if __name__ == "__main__":
    with serve() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            exercise(browser, origin)
        finally:
            browser.close()
