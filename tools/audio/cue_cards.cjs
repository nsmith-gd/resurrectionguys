// Shelf cards for the audio priority list (#94): one card per ranked cue with its sound file(s), rank,
// where it plays, carry distance, licence line and its build and gym links. Data: tools/audio/cues.cjs.
// Writes <out>/cue-cards.html, copies each cue's .ogg next to it, copies the priorities doc, and (with
// Playwright available) renders <out>/cue-cards.png.
// Run: node tools/audio/cue_cards.cjs [out]   (default .ballast/media/t94)
const fs = require('fs');
const path = require('path');
const CUES = require('./cues.cjs');

const ROOT = path.resolve(__dirname, '../..');
const out = path.resolve(ROOT, process.argv[2] || '.ballast/media/t94');
fs.mkdirSync(out, { recursive: true });
const rel = path.relative(out, ROOT).split(path.sep).join('/'); // card -> repo root, for the build links
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = (s) => s.toLowerCase().replace(/\(.*\)/, '').trim().replace(/[^a-z0-9]+/g, '-');

const cards = CUES.map((c) => {
  const tag = c.rank ? `r${String(c.rank).padStart(2, '0')}` : 'voice';
  const sounds = c.files.map((f) => {
    const name = `${tag}-${slug(c.cue)}-${path.basename(f)}`;
    fs.copyFileSync(path.join(ROOT, 'assets/audio', f), path.join(out, name));
    return `<div class="snd"><audio controls preload="none" src="${esc(name)}"></audio><code>${esc(path.basename(f))}</code></div>`;
  }).join('');
  const build = c.link
    ? `<a href="${rel}/index.html?${esc(c.link)}">index.html?${esc(c.link)}</a>`
    : '<span class="none">not in the Play page yet</span>';
  return `<section class="card${c.link ? '' : ' gymonly'}">
  <div class="rank">${c.rank ?? '—'}</div>
  <h2>${esc(c.cue)}</h2>
  <div class="meta">${c.tier ? `Tier ${c.tier}` : 'Outside the ranking'} · carry ${esc(c.carry)}</div>
  ${sounds}
  <dl>
    <dt>Where it plays</dt><dd>${esc(c.hear)}</dd>
    <dt>Build link</dt><dd>${build}</dd>
    <dt>Audio gym</dt><dd><a href="${rel}/gyms/audio.html?${esc(c.gym)}">gyms/audio.html?${esc(c.gym)}</a></dd>
    <dt>Licence</dt><dd>${esc(c.licence)}</dd>
  </dl>
</section>`;
}).join('\n');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Churchyard Cue Cards</title>
<style>
  :root { --bg: #0b1026; --fg: #e2d9c2; --acc: #f2a144; --moon: #9fb4e8; --line: #9fb4e833; --mut: #9a937f; }
  html { background: var(--bg); } body { margin: 0 auto; max-width: 1240px; padding: 20px 16px 40px; color: var(--fg); font: 14px/1.45 system-ui, sans-serif; }
  h1 { color: var(--acc); font-size: 22px; margin: 0 0 4px; } .sub { color: var(--mut); margin: 0 0 16px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 12px; }
  .card { position: relative; border: 1px solid var(--line); border-radius: 6px; padding: 12px 14px 10px 62px; background: #ffffff06; }
  .card.gymonly { border-style: dashed; }
  .rank { position: absolute; left: 12px; top: 12px; width: 38px; height: 38px; border-radius: 50%; background: var(--acc); color: var(--bg); font: bold 18px/38px system-ui; text-align: center; }
  .gymonly .rank { background: var(--moon); }
  h2 { margin: 0; font-size: 17px; } .meta { color: var(--mut); font-size: 12px; margin: 2px 0 8px; }
  .snd { display: flex; align-items: center; gap: 8px; margin: 4px 0; } .snd audio { height: 30px; width: 220px; } .snd code { font-size: 11px; color: var(--mut); }
  dl { margin: 8px 0 0; display: grid; grid-template-columns: 92px 1fr; gap: 4px 8px; font-size: 13px; }
  dt { color: var(--moon); } dd { margin: 0; } a { color: var(--acc); word-break: break-all; } .none { color: var(--mut); font-style: italic; }
</style></head><body>
<h1>The threats of a churchyard night: one card per cue</h1>
<p class="sub">Press play on a card to hear the cue. "Build link" opens the Play page where it happens (click once to start the sound); "Audio gym" plays it on its own. Full list and rules: priorities.md (copied here). Restless links turn the night threats on and put a creature in the boss's grave.</p>
<div class="grid">
${cards}
</div>
</body></html>
`;
fs.writeFileSync(path.join(out, 'cue-cards.html'), html);
fs.copyFileSync(path.join(ROOT, 'docs/audio/priorities.md'), path.join(out, 'priorities.md'));
console.log(`wrote ${path.relative(ROOT, out)}/cue-cards.html with ${CUES.length} cards`);

let chromium; try { ({ chromium } = require('playwright')); } catch { process.exit(0); }
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(out, 'cue-cards.html'));
  await p.screenshot({ path: path.join(out, 'cue-cards.png'), fullPage: true });
  await b.close();
  console.log('rendered cue-cards.png');
})();
