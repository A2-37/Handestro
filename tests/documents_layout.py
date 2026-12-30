"""Run with python tests/documents_layout.py and the camera smoke test's Playwright setup."""
import os

from playwright.sync_api import expect, sync_playwright

from camera_smoke import MOCKS, serve


def check_toolbar(page):
    assert page.evaluate("scrollX === 0 && scrollY === 0")
    expect(page.locator(".toolbar")).to_be_in_viewport(ratio=1)
    for control in page.locator(".toolbar [data-action], #pages, #scale, #full").all():
        expect(control).to_be_in_viewport(ratio=1)


def exercise(browser, origin, width, height, language):
    page = browser.new_page(viewport={"width": width, "height": height})
    page.add_init_script(MOCKS)
    page.add_init_script(f"localStorage.setItem('ep15.language', JSON.stringify('{language}'))")
    # Show the full desktop dock with a simulated bridge, without a Go process.
    page.route("**/api", lambda route: route.fulfill(json={"rev": 0, "ticket": 0, "mode": "off"}))
    page.goto(origin + "#layout-test")
    expect(page.locator("#pages")).to_have_text("1 / 3")
    expect(page.locator("#language")).to_have_value(language)
    page.evaluate("document.fonts.ready")
    expect(page.locator("#demo")).to_be_visible()
    check_toolbar(page)
    page.locator('[data-action="next"]').click()
    expect(page.locator("#pages")).to_have_text("2 / 3")
    page.locator('[data-action="zoomIn"]').click()
    expect(page.locator("#scale")).to_have_text("110%")

    full = page.locator("#full")
    full.click()
    expect(page.locator("aside")).to_be_hidden()
    check_toolbar(page)
    full.click()
    expect(page.locator("aside")).to_be_visible()
    check_toolbar(page)

    if width > 880:
        # Tab from the toolbar through the camera controls into the scrolling panel.
        full.focus()
        switch = page.locator("#mode")
        for _ in range(8):
            page.keyboard.press("Tab")
            if switch.evaluate("el => el === document.activeElement"):
                break
        expect(switch).to_be_focused()
        expect(switch).to_be_in_viewport(ratio=1)
        assert switch.evaluate("""el => el.matches(':focus-visible') &&
            getComputedStyle(el).outlineStyle !== 'none'""")
        page.locator("#file").set_input_files({
            "name": "long.html", "mimeType": "text/html", "buffer": b"<p>Line</p>" * 150,
        })
        viewer = page.locator("#mount .scroll")
        expect(viewer).to_be_visible()
        page.locator('[data-action="next"]').click()
        assert viewer.evaluate("el => el.scrollTop > 0")
        check_toolbar(page)
    page.close()
    print("PASS", width, height, language)


if __name__ == "__main__":
    with serve() as url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            for size in [(900, 540), (1100, 600), (360, 640), (1280, 720)]:
                for lang in ("en", "de"):
                    exercise(browser, url, *size, lang)
        finally:
            browser.close()
