// 字型自架：網站不連 Google、每個字型的檔案都在、字型選擇器的預覽迷你字型涵蓋所有預覽文字（npm test 會跑）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONTS, PREVIEW_TEXT } from '../scripts/fetch-fonts.mjs';

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (p) => readFileSync(join(PUB, p), 'utf8');
const app = read('app.js');

test('首頁：不連 Google、CSP 只允許自己的網域載入樣式和字型、預設字型用自架的', () => {
  const html = read('index.html');
  assert.ok(!/googleapis|gstatic/.test(html), 'index.html 還有 Google Fonts');
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /style-src 'self';/);
  assert.match(csp, /font-src 'self';/);
  assert.match(html, /href="\/fonts\/huninn\.css" data-family="Huninn"/);
  assert.match(html, /href="\/fonts\/noto-sans-tc\.css" data-family="Noto Sans TC"/);
  assert.ok(!/googleapis|gstatic/.test(app), 'app.js 還有 Google Fonts');
});

test('每個字型：app.js 的 FONT_CSS 指到的 CSS 都在，CSS 裡的每個分片檔都在、font-family 對得上', () => {
  const block = app.match(/const FONT_CSS = \{([\s\S]*?)\};/)[1];
  const map = [...block.matchAll(/'([^']+)':\s*'([^']+)'/g)].map((m) => [m[1], m[2]]);
  assert.equal(map.length, 12);
  for (const [family, css] of map) {
    assert.ok(existsSync(join(PUB, css)), `${css} 不存在`);
    const text = read(css);
    assert.ok(text.includes(`font-family: '${family}'`) || text.includes(`font-family: "${family}"`) || text.includes(`font-family:'${family}'`), `${css} 的 font-family 不是 ${family}`);
    const files = [...text.matchAll(/url\(["']?(\/fonts\/[^)"']+)/g)].map((m) => m[1]);
    assert.ok(files.length >= 50, `${css} 分片太少（${files.length}）`);
    for (const f of files) assert.ok(existsSync(join(PUB, f)), `${f} 不存在`);
  }
  // TYPEFACES 用到的 family 都在 FONT_CSS 裡
  const used = new Set([...app.match(/const TYPEFACES = \[([\s\S]*?)\n\];/)[1].matchAll(/families: \[([^\]]*)\]/g)]
    .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])));
  for (const f of used) assert.ok(map.some(([k]) => k === f), `TYPEFACES 用到的 ${f} 沒有自架 CSS`);
});

test('授權：每套 Google Fonts 字型都附 SIL OFL 授權檔', () => {
  for (const f of FONTS) {
    const p = join(PUB, 'fonts', `LICENSE-${f.slug}.txt`);
    assert.ok(existsSync(p), `缺 LICENSE-${f.slug}.txt`);
    assert.match(readFileSync(p, 'utf8'), /SIL OPEN FONT LICENSE/i);
  }
});

test('字型選擇器預覽：previews.css 有 10 套「<名稱> 預覽」，檔案都在；預覽文字涵蓋所有字型名稱和範例句', () => {
  const css = read('fonts/previews.css');
  for (const f of FONTS) {
    assert.ok(css.includes(`font-family: '${f.family} 預覽'`), `previews.css 缺 ${f.family}`);
    assert.ok(readdirSync(join(PUB, 'fonts', f.slug)).some((x) => x.startsWith('preview-')), `${f.slug} 缺 preview 檔`);
  }
  for (const m of css.matchAll(/url\((\/fonts\/[^)]+)\)/g)) assert.ok(existsSync(join(PUB, m[1])), `${m[1]} 不存在`);
  const sample = app.match(/const TF_SAMPLE = '([^']+)'/)[1];
  const names = [...app.match(/const TYPEFACES = \[([\s\S]*?)\n\];/)[1].matchAll(/name: '([^']+)'/g)].map((m) => m[1]);
  const need = new Set([...(sample + names.join('') + '（預設）')].filter((c) => c.trim()));
  const missing = [...need].filter((c) => !PREVIEW_TEXT.includes(c));
  assert.deepEqual(missing, [], '改了字型名稱或範例句：更新 scripts/fetch-fonts.mjs 的 PREVIEW_TEXT 並重跑 --previews-only');
  // app.js 的預覽清單和 fetch-fonts 的字型一致
  const pv = app.match(/const PREVIEW_FAMILIES = new Set\(\[([\s\S]*?)\]\)/)[1];
  assert.deepEqual([...pv.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), FONTS.map((f) => f.family).sort());
});
