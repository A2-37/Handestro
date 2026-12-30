"""Switch classic workspaces from Documents with mock video and no Windows input."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from camera_smoke import MOCKS, serve


def prepare(browser, origin):
    page = browser.new_page(viewport={"width": 1000, "height": 650})
    page.set_default_timeout(6000)
    errors, ops = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(MOCKS)

    def api(route):
        ops.append(route.request.post_data_json["op"])
        route.fulfill(json={"mode": "off", "rev": 1, "ticket": 0, "session": 1,
                            "reason": "", "screens": [
                                {"name": "Mock", "width": 1000, "height": 650}]})

    page.route("**/api", api)
    page.route("**/deck-cards", lambda route: route.fulfill(json=[
        {"id": "deck-1", "title": "Eğitim", "label": "Kamera kapalı", "detail": "Öğrenme"}
    ]))
    page.route("**/models/*.task", lambda route: route.fulfill(status=200, headers={"content-length": "1"}, body="x"))
    page.goto(origin + "#fixture")
    expect(page.locator("#pages")).to_have_text("1 / 3")
    return page, errors, ops


def screenshot(page, name):
    if os.environ.get("HANDESTRO_SCREENSHOTS"):
        page.screenshot(path=Path(os.environ["HANDESTRO_SCREENSHOTS"]) / f"{name}.png")


def check_layout(page, selector):
    box = page.locator(selector)
    expect(box).to_be_visible()
    assert box.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), selector


def enter(page, launcher, language, title):
    expect(page.locator("#language")).to_have_value(language)
    page.locator("#" + launcher).click()
    expect(page).to_have_title("Handestro · " + title)
    expect(page.locator("html")).to_have_attribute("lang", "tr" if language == "tr" else "en")
    assert page.evaluate("cameras.calls.length") == 0


def back(page, language):
    page.locator("#documents").click()
    expect(page.locator("#language")).to_have_value(language)
    expect(page.locator("#pages")).to_have_text("1 / 3")
    assert page.evaluate("cameras.calls.length") == 0


def studio(page, language):
    tr = language == "tr"
    enter(page, "studioPanel", language, "3B Stüdyo" if tr else "3D Studio")
    check_layout(page, "#studio")
    canvas = page.locator("#studio canvas")
    expect(canvas).to_have_accessible_name("Etkileşimli jiroskop" if tr else "Interactive gyroscope")
    expect(canvas).to_have_accessible_description(re.compile("oklarla döndür" if tr else "arrow keys"))
    expect(page.locator("[data-quit]")).to_have_accessible_name("Atölyeyi kapat" if tr else "Close Studio")
    expect(page.locator("[data-state]")).to_have_text("Hareket bekleniyor" if tr else "Waiting for a gesture")
    expect(page.locator("[data-camera]")).to_have_text("Kamerayı aç" if tr else "Start camera")
    expect(page.locator("[data-reset]")).to_be_in_viewport(ratio=.99)
    screenshot(page, "studio-" + language)
    canvas.focus()
    for key in ["ArrowRight", "q", "e", "="]:
        page.keyboard.press(key)
    expect(page.locator("[data-zoom]")).to_have_text("%110" if tr else "110%")
    page.locator("[data-parts]").click()
    expect(page.locator("[data-parts]")).to_have_text("Birleştir" if tr else "Reassemble")
    page.locator("[data-reset]").click()
    expect(page.locator("[data-zoom]")).to_have_text("%100" if tr else "100%")
    expect(page.locator("[data-parts]")).to_have_text("Parçaları ayır" if tr else "Separate parts")
    page.locator("[data-quit]").click()
    assert page.evaluate("cameras.calls.length") == 0
    back(page, language)
    enter(page, "studioPanel", language, "3B Stüdyo" if tr else "3D Studio")
    page.locator("[data-camera]").click()
    expect(page.locator("[data-camera]")).to_have_text("Kamerayı kapat" if tr else "Stop camera")
    expect(page.locator("[data-state]")).to_have_text("El bekleniyor" if tr else "Waiting for a hand")
    page.keyboard.press("F8")
    expect(page.locator("[data-note]")).to_have_text("El kontrolü durdu." if tr else "Hand control paused.")
    expect(page.locator("[data-resume]")).to_have_text("Sürdür" if tr else "Resume")
    page.locator("[data-resume]").click()
    expect(page.locator("[data-resume]")).to_be_hidden()
    page.locator("[data-camera]").click()
    page.wait_for_function("!cameras.live.length")
    back(page, language)


def viewer(page, language):
    tr = language == "tr"
    enter(page, "classic", language, "3B Sunumlar" if tr else "3D viewer")
    expect(page.locator("#deckTitle")).to_have_text("3B sunumlar" if tr else "3D viewer")
    expect(page.locator("#epImport")).to_have_text("HTML aç" if tr else "Open HTML")
    # These strings belong to the deck, even when they also appear in the UI catalogue.
    expect(page.locator("#epShelf h2")).to_have_text("Eğitim")
    expect(page.locator("#epShelf .cover span")).to_have_text("Kamera kapalı")
    expect(page.locator("#epShelf p")).to_have_text("Öğrenme")
    expect(page.locator("#epShelf [data-manual]")).to_have_text("Kamerasız aç" if tr else "Open without camera")
    page.locator("#epFile").set_input_files({
        "name": "Kamera kapalı.html", "mimeType": "text/html",
        "buffer": "<body><h1>Öğrenme</h1><canvas></canvas></body>".encode()
    })
    expect(page.locator("#epName")).to_have_text("Kamera kapalı.html")
    expect(page.frame_locator("#theatre iframe").locator("h1")).to_have_text("Öğrenme")
    expect(page.locator("#epStatus")).to_have_text("Kamera kapalı" if tr else "Camera off")
    expect(page.locator("#epBack")).to_have_accessible_name("Sunumlara dön" if tr else "Back to presentations")
    expect(page.locator("#epPower")).to_have_accessible_name("El kontrolünü başlat" if tr else "Start hand control")
    expect(page.locator("#epZoom")).to_have_text("%100" if tr else "100%")
    page.locator("[data-cmd=in]").click()
    expect(page.locator("#epZoom")).to_have_text("%120" if tr else "120%")
    page.locator("[data-cmd=play]").click()
    expect(page.locator("[data-cmd=play]")).to_have_accessible_name("Oynatmayı durdur" if tr else "Pause playback")
    page.locator("#epHelp").click()
    expect(page.locator("#epGuide h2")).to_have_text("Hareket rehberi" if tr else "Gesture guide")
    expect(page.locator("#epPose")).to_contain_text("Rehber açık" if tr else "Guide open")
    screenshot(page, "viewer-guide-" + language)
    page.locator("#epDismiss").click()
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#epPower").click()
    expect(page.locator("#epStatus")).to_have_text("El kontrolü açık" if tr else "Hand control on")
    page.locator("#epSelect").click()
    expect(page.locator("#epSelect")).to_have_text("Yalnızca işaretçi" if tr else "Pointer only")
    page.locator("#epPause").click()
    expect(page.locator("#epPause")).to_have_text("Sürdür" if tr else "Resume")
    page.locator("#epPower").click()
    expect(page.locator("#epNotice")).to_have_text("Kamera kapatıldı." if tr else "Camera stopped.")
    page.locator("#epBack").click()
    page.wait_for_function("!cameras.live.length")
    back(page, language)


def learning(page, language):
    tr = language == "tr"
    enter(page, "learningPanel", language, "Kişisel öğrenme" if tr else "Personal learning")
    check_layout(page, "#mind")
    expect(page.locator("#mindState")).to_have_text("Temel denetim etkin" if tr else "Base controls active")
    expect(page.locator("#realPose")).to_have_accessible_name("Hareketin doğru etiketi" if tr else "Correct gesture label")
    expect(page.locator("#count-pinch th")).to_have_text("Kıstırma" if tr else "Pinch")
    expect(page.locator("#count-pinch td").last).to_have_text("Eksik" if tr else "Missing")
    expect(page.locator("#lastPose")).to_have_text("Yakın zamanda hareket yok" if tr else "No recent gesture")
    expect(page.locator("#count-idle td").last).to_have_text("Hazır" if tr else "Ready")
    expect(page.locator("#mindCount")).to_have_text("4 örnek" if tr else "4 samples")
    expect(page.locator("#mindStats")).to_have_text("Son aday · 3 / 4 doğru · 1 yanlış komut" if tr else
                                                   "Latest candidate · 3 / 4 correct · 1 false command")
    screenshot(page, "learning-" + language)
    page.locator("#autoLearn").uncheck()
    expect(page.locator("#mindHint")).to_have_text("Öğrenme kapalı" if tr else "Learning off")
    page.locator("#autoLearn").check()
    page.locator("#eraseModel").click()
    expect(page.locator("#eraseModel")).to_have_text("Silme işlemini onayla" if tr else "Confirm deletion")
    expect(page.locator("#fixResult")).to_contain_text("Eğitim profili korunur" if tr else "training profile will be kept")
    page.locator("#mindClose").click()
    page.locator("#mindOpen").click()
    expect(page.locator("#eraseModel")).to_have_text("Verileri sil" if tr else "Delete data")
    page.locator("#openLesson").click()
    expect(page.locator("#coach")).to_have_accessible_name("Kişisel eğitim" if tr else "Personal training")
    page.keyboard.press("Escape")
    assert page.evaluate("cameras.calls.length") == 0
    back(page, language)


def training(page, language):
    tr = language == "tr"
    enter(page, "training", language, "Kişisel eğitim" if tr else "Personal training")
    check_layout(page, "#coach")
    expect(page.locator("#poseList b")).to_have_count(9)
    expect(page.locator("#poseList b").last).to_have_text("9 · Eli indirme" if tr else "9 · Lowering your hand")
    expect(page.locator("#distanceCm")).to_have_attribute("placeholder", "Örn. 150" if tr else "e.g. 150")
    expect(page.locator("#cameraKind option[value=internal]")).to_have_text("Dahili" if tr else "Built-in")
    expect(page.locator("#coach [data-close]")).to_have_accessible_name("Eğitimi kapat" if tr else "Close training")
    screenshot(page, "training-" + language)
    page.locator("#historyTitle").click()
    expect(page.locator("#historyTitle")).to_have_text("Sonuç geçmişi · 1 kayıt" if tr else "Result history · 1 result")
    expect(page.locator("#historyRows")).to_contain_text("Profil sınaması · 150 cm · Harici USB" if tr else "Profile test · 150 cm · External USB")
    expect(page.locator("[data-download]")).to_have_accessible_name(re.compile("tarihli sonucu indir" if tr else "Download result from"))
    prompts = []

    def cancel(dialog):
        prompts.append(dialog.message)
        dialog.dismiss()

    page.once("dialog", cancel)
    page.locator("[data-remove]").click()
    assert ("tarihli sonuç silinsin mi?" if tr else "Delete the result from") in prompts[-1]
    page.locator("#historyTitle").click()
    page.locator("#transferTitle").click()
    expect(page.locator("#importProfile")).to_have_text("Profili içe aktar" if tr else "Import profile")
    page.locator("#profileFile").set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b"{}"})
    expect(page.locator("#transferStatus")).to_contain_text("Geçerli bir Handestro" if tr else "Select a valid Handestro")
    page.locator("#transferTitle").click()
    expect(page.locator("#testSaved")).to_have_text("Kayıtlı profili sına" if tr else "Test saved profile")
    expect(page.locator("#prepNote")).to_contain_text("Önceki sürümün profili var." if tr else "previous version")
    page.once("dialog", cancel)
    page.locator("#clearProfile").click()
    assert ("profillerini silmek" if tr else "Delete current and older") in prompts[-1]
    assert page.evaluate("cameras.calls.length") == 0
    page.locator("#goLearn").click()
    expect(page.locator("#round")).to_have_text("1. tur · Rahat duruş" if tr else "Round 1 · Relaxed position")
    expect(page.locator("#prompt")).to_have_text("İşaret et" if tr else "Point")
    expect(page.locator("#instruction")).to_contain_text("İşaret parmağın" if tr else "Your index finger")
    expect(page.locator("#captureStatus")).to_have_text("Tek el göster" if tr else "Show one hand")
    screenshot(page, "lesson-" + language)
    page.locator("#rest").click()
    expect(page.locator("#coachText")).to_have_text("Ara verildi. Bu adım yeniden başlayacak." if tr else "Paused. This step will restart.")
    page.locator("#rest").click()
    expect(page.locator("#captureStatus")).to_have_text("Tek el göster" if tr else "Show one hand")
    page.locator("#coach [data-close]").click()
    page.locator("#camera").click()
    page.wait_for_function("!cameras.live.length")
    back(page, language)


def exercise(browser, origin):
    page, errors, ops = prepare(browser, origin)
    try:
        # Minimal legacy entries. Showing them in another language must not rewrite them.
        page.evaluate("""() => {
          const widths = [.25,.27,.32,.33,.21,.34,.32,.29,.31,.34,.41,.19,.20,.25,.27]
          const classes = ['point','pinch','v','next','prev','idle'].map((label,i)=>({
            label,radius:.8,prototypes:[0,1].map(()=>widths.map(n=>n+i*.1))
          }))
          localStorage.setItem('elpilot.personal.12.1',JSON.stringify({passed:true,use:false,
            model:{version:'ElPilot-personal-1',widths,classes}}))
          const examples = [1,2,3,4].map(id=>({id,group:id,y:'idle',role:id===4?'test':'train',
            x:Array.from({length:16},()=>Array(24).fill(0))}))
          localStorage.setItem('elpilot.temporal.14.0',JSON.stringify({
            schema:1,collect:true,apply:true,examples,serial:0,current:null,previous:null,
            last:{reason:'unsafe',after:{correct:3,count:4,falseCommands:1}}
          }))
          localStorage.setItem('elpilot.results.v1', JSON.stringify([{
            session:{finishedAt:'2026-01-11T12:00:00Z',distanceCm:150,cameraTypeName:'Harici USB'},
            passed:true,correct:9,total:9,checkOnly:true,details:[]
          }]))
        }""")
        records = """() => ['elpilot.personal.12.1','elpilot.personal.12.2','elpilot.results.v1','elpilot.temporal.14.0']
                            .map(k=>localStorage.getItem(k))"""
        original = page.evaluate(records)
        for language in ("en", "tr", "de"):
            page.locator("#language").select_option(language)
            page.set_viewport_size({"width": 900, "height": 540})
            studio(page, language)
            page.set_viewport_size({"width": 1200, "height": 820})
            viewer(page, language)
            learning(page, language)
            training(page, language)
            assert page.evaluate(records) == original
            assert not errors, errors
            assert not {"arm", "frame", "quit"}.intersection(ops), ops
            print("PASS", language, "Studio, 3D viewer, Learning, Training and saved data")
    finally:
        page.close()


if __name__ == "__main__":
    with serve() as origin, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            exercise(browser, origin)
        finally:
            browser.close()
