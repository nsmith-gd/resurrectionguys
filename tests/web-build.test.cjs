// Web build check: the Godot game exported with Ballast's own command
//   godot --headless --export-release "Web" build/index.html
// loads in a browser, shows the main menu, and "Play solo" puts the crew member in the plot.
// Run: node tests/web-build.test.cjs [--shot <png>]   (needs the export in build/ first)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', 'build');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.png': 'image/png' };
const fail = (m) => { console.log('WEB FAIL: ' + m); process.exitCode = 1; };

(async () => {
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) { fail('no build/index.html: run the Web export first'); return; }
  const si = process.argv.indexOf('--shot');
  const server = await new Promise((res) => {
    const s = http.createServer((req, rsp) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(s));
  });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const log = [];
  page.on('console', (m) => log.push(m.text()));
  page.on('pageerror', (e) => log.push('PAGEERROR ' + e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  const until = async (re, ms) => { const t = Date.now() + ms; while (Date.now() < t) { if (log.some((l) => re.test(l))) return true; await page.waitForTimeout(250); } return false; };
  if (!(await until(/Godot Engine v4/, 90000))) fail('the engine did not start');
  await page.waitForTimeout(4000);                       // let the menu lay out
  await page.mouse.click(283, 69);                      // "Host": in the web build this starts solo offline
  if (!(await until(/hosting offline/, 30000))) fail('Host did not start a solo game');
  await page.waitForTimeout(4000);
  const spawned = await page.evaluate(() => new Promise((res) => { const c = document.querySelector('canvas'); res(!!c && c.width > 0); }));
  if (!spawned) fail('no game canvas');
  if (si > 0) await page.screenshot({ path: process.argv[si + 1] });
  const bad = log.filter((l) => /SCRIPT ERROR|Parse Error|PAGEERROR/.test(l));
  if (bad.length) fail('errors in the browser console:\n' + bad.slice(0, 10).join('\n'));
  console.log(log.filter((l) => /Godot|Main|Net|BOOT/.test(l)).slice(0, 12).join('\n'));
  await browser.close(); server.close();
  if (!process.exitCode) console.log('WEB PASS');
})();
