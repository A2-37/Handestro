"""Optional local browser tests. See README.md. No personal documents needed."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

from docx import Document
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pptx import Presentation
from pptx.util import Inches
from reportlab.pdfgen.canvas import Canvas


def make_fixtures(folder):
    image = folder / 'image.png'
    Image.new('RGB', (160, 90), 'red').save(image)
    slides, text = Presentation(), Document()
    pdf = Canvas(str(folder / 'example.pdf'))
    for i in range(3):
        title = f'Page {i + 1}'
        slide = slides.slides.add_slide(slides.slide_layouts[1])
        slide.shapes.title.text = title
        slide.shapes.add_picture(str(image), Inches(3), Inches(2))
        pdf.drawString(120, 650, title)
        pdf.drawImage(str(image), 130, 280 + 50 * i)
        pdf.showPage()
        if i:
            text.add_page_break()
        text.add_heading(title, level=1)
        text.add_paragraph('中文, русский, çğıü')
        text.add_picture(str(image))
        text.add_table(rows=1, cols=2).cell(0, 1).text = 'Table'
    slides.save(str(folder / 'example.pptx'))
    text.save(str(folder / 'example.docx'))
    pdf.save()
    if shutil.which('soffice'):
        subprocess.run(
            ['soffice', '-env:UserInstallation=' + (folder / 'profile').as_uri(),
             '--headless', '--convert-to', 'doc', 'example.docx'],
            cwd=folder, check=True, timeout=80)
    (folder / 'example.html').write_text('''
       <style>body {background-image:url("https://invalid.invalid/background")}</style>
       <script>window.UNEXPECTED = true</script>
       <section><h1>Page 1</h1><img src="https://invalid.invalid/image"></section>
       <section><h1>Page 2</h1><iframe src="https://invalid.invalid/frame"></iframe></section>
       <section><h1>Page 3</h1><a href="javascript:void(0)">link</a></section>
    ''', encoding='utf8')
    (folder / 'long.htm').write_text('<p>Long paragraph</p>' * 250, encoding='utf8')
    (folder / 'bad.pptx').write_bytes(b'not a real archive')


class LocalAssets(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; worker-src 'self' blob:; "
                         "script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; "
                         "font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'")
        super().end_headers()

    def log_message(self, *_):
        pass


@contextmanager
def serve(workspace=False):
    root = Path(__file__).resolve().parent
    if workspace:
        root = root.parent
    handler = partial(LocalAssets, directory=str(root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()


def exercise(browser, folder, url):
    tab = browser.new_page(viewport={'width': 960, 'height': 650})
    external, errors = [], []

    def local_only(route):
        if route.request.url.startswith(url) and route.request.method == 'GET':
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()

    tab.route('**/*', local_only)
    tab.on('pageerror', lambda error: errors.append(str(error)))
    tab.goto(url)
    tab.evaluate("""async () => {
      const {openDocument} = await import('./index.mjs')
      document.body.replaceChildren()
      const mount = document.body.appendChild(document.createElement('div'))
      mount.style.cssText='width:900px;height:600px'
      const input = document.body.appendChild(document.createElement('input'))
      input.type='file'
      window.preview = async () => {
        window.reader?.destroy()
        window.reader = await openDocument(input.files[0], mount)
      }
      window.root = () => mount.firstChild?.shadowRoot
    }""")
    for sample in sorted(folder.glob('example.*')):
        tab.locator('input').set_input_files(sample)
        tab.evaluate('preview()')
        if sample.suffix == '.doc':
            assert '中文' in tab.evaluate("root().querySelector('main').textContent")
        else:
            assert tab.evaluate('reader.total') == 3, sample
            tab.evaluate('reader.next()')
            assert tab.evaluate('reader.page') == 2
        if sample.suffix in ('.pptx', '.pdf'):
            tab.wait_for_function("""() => {
              const c = root().querySelector('canvas')
              if (!c) return false
              const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data
              for (let i=0; i<pixels.length; i+=4)
                if(pixels[i]>230 && pixels[i+1]<10 && pixels[i+2]<10) return true
              return false
            }""", timeout=6000)
        elif sample.suffix == '.docx':
            assert tab.evaluate("root().querySelectorAll('table').length") == 3
        elif sample.suffix == '.html':
            assert not tab.evaluate("window.UNEXPECTED || !!root().querySelector('script,iframe,img,a')")
        tab.evaluate('reader.zoom(1)')
        assert tab.evaluate('reader.zoomLevel') == 110
        tab.evaluate('reader.resetZoom()')
        assert tab.evaluate('reader.zoomLevel') == 100
        tab.evaluate('reader.end()')
        assert tab.evaluate('reader.page === reader.total')
        tab.evaluate('reader.previous()')
        tab.evaluate('reader.home()')
        assert tab.evaluate('reader.page') == 1
        print('PASS', sample.suffix)
    tab.locator('input').set_input_files(folder / 'long.htm')
    tab.evaluate('preview()')
    assert tab.evaluate('reader.total > 3')
    tab.evaluate('reader.next()')
    assert tab.evaluate("root().querySelector('.scroll').scrollTop > 0")
    tab.evaluate('reader.destroy()')
    assert tab.evaluate('!root()')
    tab.locator('input').set_input_files(folder / 'bad.pptx')
    assert tab.evaluate("preview().catch(e=>e.message)") == 'invalidDocument'
    assert not errors, errors
    assert not external, external
    print('PASS scrolling, cleanup, invalid input and request isolation')


def workspace_races(browser, url):
    tab = browser.new_page(viewport={'width': 960, 'height': 650})
    errors, external = [], []
    tab.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.url.startswith(url) and route.request.method == 'GET':
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()

    tab.route('**/*', local_only)
    tab.add_init_script("""(() => {
      const original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function() {
        const bytes = await original.call(this);
        if (this.name !== 'slow.html') return bytes;
        return new Promise((resolve, reject) => {
          window.releaseRead = fail => {
            delete window.releaseRead;
            delete document.body.dataset.pendingRead;
            if (fail) reject(new Error('synthetic failed read'));
            else resolve(bytes);
          };
          document.body.dataset.pendingRead = 'true';
        });
      };
    })()""")

    def select(name, heading, count):
        html = ''.join(f'<section><h1>{heading} {i+1}</h1></section>' for i in range(count))
        tab.locator('#file').set_input_files({
            'name': name, 'mimeType': 'text/html', 'buffer': html.encode()
        })

    def begin():
        select('slow.html', 'Slow A', 3)
        expect(tab.locator('body')).to_have_attribute('data-pending-read', 'true')
        expect(tab.locator('#busy')).to_be_visible()

    def release(fail=False):
        # Let all continuations and layout notifications run after the gated
        # promise settles; no guessed delay controls the ordering.
        tab.evaluate("""async fail => {
          window.releaseRead(fail);
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        }""", fail)

    def confirm_b():
        expect(tab.locator('#filename')).to_have_text('new.html')
        expect(tab.locator('#pages')).to_have_text('1 / 2')
        expect(tab.locator('#mount h1').first).to_have_text('New B 1')
        expect(tab.locator('#busy')).to_be_hidden()
        expect(tab.locator('#alert')).to_be_hidden()
        expect(tab.locator('#mount h1').last).to_have_text('New B 2')

    try:
        tab.goto(url)
        expect(tab.locator('#pages')).to_have_text('1 / 3')
        for fail in (False, True):
            begin()
            select('new.html', 'New B', 2)
            confirm_b()
            release(fail)
            confirm_b()
            tab.locator('[data-action=next]').click()
            expect(tab.locator('#pages')).to_have_text('2 / 2')
        begin()
        tab.locator('#close').click()
        release()
        expect(tab.locator('#demo')).to_be_visible()
        expect(tab.locator('#filename')).to_have_text('Practice deck')
        expect(tab.locator('#pages')).to_have_text('1 / 3')
        expect(tab.locator('#busy')).to_be_hidden()
        expect(tab.locator('#alert')).to_be_hidden()
        expect(tab.locator('#mount')).to_be_empty()
        assert not errors, errors
        assert not external, external
        print('PASS workspace superseded reads, failed read, close during load')
    finally:
        tab.close()


if __name__ == '__main__':
    with TemporaryDirectory() as files, serve() as origin, sync_playwright() as p:
        directory = Path(files)
        make_fixtures(directory)
        chromium = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        try:
            exercise(chromium, directory, origin)
            with serve(workspace=True) as workspace_origin:
                workspace_races(chromium, workspace_origin)
        finally:
            chromium.close()
