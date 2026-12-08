#!/usr/bin/env node
// 把 Google Fonts 的字型下載到 public/fonts/ 自己架（網站不連 Google、不用 CDN）。
// 照 Google 切好的分片（unicode-range）存成 public/fonts/<slug>/<n>.woff2，CSS 寫成 public/fonts/<slug>.css：
// 瀏覽器只下載畫面上真的用到的那幾片，第一次看到的字才下載（跟辰宇落雁體、清松手寫體一樣）。
// 授權（SIL Open Font License）一併存成 public/fonts/LICENSE-<slug>.txt。
//
// 另外每套字型再抓一份「只有字型選擇器預覽用到的那幾十個字」的迷你字型（preview.woff2，幾 KB～幾十 KB），
// 合成 public/fonts/previews.css（font-family 叫「<名稱> 預覽」）：打開字型選擇器時只下載這些，不用抓十幾片。
// app.js 的字型名稱或 TF_SAMPLE 改了，要重跑一次（PREVIEW_TEXT 也要跟著改）。
//
// 用法：node scripts/fetch-fonts.mjs                    → 全部（字型＋預覽）
//       node scripts/fetch-fonts.mjs huninn ...         → 只抓指定的 slug
//       node scripts/fetch-fonts.mjs --previews-only    → 只重抓預覽用的迷你字型
// 需要連得到 fonts.googleapis.com、fonts.gstatic.com、raw.githubusercontent.com（只在更新字型時跑，網站本身不連）。
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FONTS = [
  // slug、CSS 裡的 font-family、向 Google 要的規格（可變字重用範圍，一套分片包含所有粗細）、授權在 google/fonts 的資料夾
  { slug: 'huninn', family: 'Huninn', spec: 'Huninn', ofl: 'huninn' },
  { slug: 'noto-sans-tc', family: 'Noto Sans TC', spec: 'Noto Sans TC:wght@300..700', fallback: 'Noto Sans TC:wght@300;400;500;700', ofl: 'notosanstc' },
  { slug: 'noto-serif-tc', family: 'Noto Serif TC', spec: 'Noto Serif TC:wght@400..700', fallback: 'Noto Serif TC:wght@400;600;700', ofl: 'notoseriftc' },
  { slug: 'lxgw-wenkai-tc', family: 'LXGW WenKai TC', spec: 'LXGW WenKai TC:wght@400;700', ofl: 'lxgwwenkaitc' },
  { slug: 'iansui', family: 'Iansui', spec: 'Iansui', ofl: 'iansui' },
  { slug: 'lxgw-marker-gothic', family: 'LXGW Marker Gothic', spec: 'LXGW Marker Gothic', ofl: 'lxgwmarkergothic' },
  { slug: 'klee-one', family: 'Klee One', spec: 'Klee One', ofl: 'kleeone' },
  { slug: 'yomogi', family: 'Yomogi', spec: 'Yomogi', ofl: 'yomogi' },
  { slug: 'hachi-maru-pop', family: 'Hachi Maru Pop', spec: 'Hachi Maru Pop', ofl: 'hachimarupop' },
  { slug: 'yuji-syuku', family: 'Yuji Syuku', spec: 'Yuji Syuku', ofl: 'yujisyuku' },
];

// 字型選擇器預覽會畫的字：每個字型的名稱、「（預設）」、範例句 TF_SAMPLE（public/app.js）
export const PREVIEW_TEXT = '粉圓＋黑體宋體楷書系統字芫荽辰宇落雁清松手寫霞鶩漫黑硬筆隨八丸毛（預設）晚餐吃什麼？記得帶傘喔KleeYomogiPOPYujiAa 123';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fonts');
// 用新版瀏覽器的 User-Agent，Google 才會回 woff2 分片
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function get(url, as = 'text') {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA } });
      if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
      return as === 'bytes' ? new Uint8Array(await r.arrayBuffer()) : await r.text();
    } catch (e) {
      if (e.status && e.status < 500) throw e;
      if (attempt >= 3) throw e;
      await new Promise((res) => setTimeout(res, 800 * attempt));
    }
  }
}

const cssUrl = (spec, text) => `https://fonts.googleapis.com/css2?family=${spec.replace(/ /g, '+')}`
  + (text ? `&text=${encodeURIComponent(text)}` : '') + '&display=swap';

// 預覽用的迷你字型：Google 的 text= 只回傳這幾十個字；存成 <slug>/preview-<n>.woff2 和 <slug>/preview.css
async function fetchPreview(f) {
  let css;
  try { css = await get(cssUrl(f.spec, PREVIEW_TEXT)); } catch (e) {
    if (!f.fallback) throw e;
    css = await get(cssUrl(f.fallback, PREVIEW_TEXT));
  }
  const urls = [...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]))];
  if (!urls.length) throw new Error('預覽 CSS 裡沒有字型檔網址');
  const dir = join(ROOT, f.slug);
  mkdirSync(dir, { recursive: true });
  let bytes = 0;
  const local = new Map();
  for (let i = 0; i < urls.length; i++) {
    const data = await get(urls[i], 'bytes');
    writeFileSync(join(dir, `preview-${i}.woff2`), data);
    bytes += data.byteLength;
    local.set(urls[i], `/fonts/${f.slug}/preview-${i}.woff2`);
  }
  const out = css.replace(/\/\*[^*]*\*\/\s*/g, '')
    .replace(/font-family:\s*'[^']+'/g, `font-family: '${f.family} 預覽'`)
    .replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, (_, u) => `url(${local.get(u)})`)
    // text= 的字型檔網址是「/l/font?kit=…」不帶副檔名，Google 只寫 format('woff2') 或沒寫：統一標成 woff2
    .replace(/url\((\/fonts\/[^)]+)\)(?!\s*format)/g, "url($1) format('woff2')");
  writeFileSync(join(dir, 'preview.css'), out.trim() + '\n');
  return { kb: bytes / 1024 };
}

// 把每套字型的 preview.css 合成 public/fonts/previews.css
function writePreviewsCss() {
  const parts = [`/* 字型選擇器預覽用的迷你字型（只有預覽那幾十個字），scripts/fetch-fonts.mjs 產生，不要手改 */`];
  for (const f of FONTS) {
    const p = join(ROOT, f.slug, 'preview.css');
    if (existsSync(p)) parts.push(readFileSync(p, 'utf8').trim());
  }
  writeFileSync(join(ROOT, 'previews.css'), parts.join('\n') + '\n');
}

async function fetchFont(f) {
  let css;
  try { css = await get(cssUrl(f.spec)); } catch (e) {
    if (!f.fallback) throw e;
    css = await get(cssUrl(f.fallback));
  }
  const urls = [...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]))];
  if (!urls.length) throw new Error('CSS 裡沒有字型檔網址');
  const dir = join(ROOT, f.slug);
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const local = new Map(urls.map((u, i) => [u, `/fonts/${f.slug}/${i}.woff2`]));
  let bytes = 0;
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      const data = await get(urls[i], 'bytes');
      writeFileSync(join(dir, `${i}.woff2`), data);
      bytes += data.byteLength;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const out = `/* ${f.family}：從 Google Fonts 下載後自架（scripts/fetch-fonts.mjs 產生，不要手改），授權見 LICENSE-${f.slug}.txt */\n`
    + css.replace(/\/\*[^*]*\*\/\s*/g, '').replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, (_, u) => `url(${local.get(u)})`);
  writeFileSync(join(ROOT, `${f.slug}.css`), out);
  let license = '';
  try { license = await get(`https://raw.githubusercontent.com/google/fonts/main/ofl/${f.ofl}/OFL.txt`); } catch {}
  if (license) writeFileSync(join(ROOT, `LICENSE-${f.slug}.txt`), license);
  return { files: urls.length, mb: bytes / 1048576, license: !!license };
}

// 被測試 import 時只拿 FONTS／PREVIEW_TEXT，不下載
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();

async function main() {
const args = process.argv.slice(2);
const previewsOnly = args.includes('--previews-only');
const only = args.filter((a) => !a.startsWith('--'));
const list = only.length ? FONTS.filter((f) => only.includes(f.slug)) : FONTS;
if (only.length && list.length !== only.length) { console.error('不認得的 slug：', only.filter((s) => !FONTS.some((f) => f.slug === s)).join('、')); process.exit(2); }
let fail = 0;
let total = 0;
let previewKb = 0;
for (const f of list) {
  try {
    if (!previewsOnly) {
      const r = await fetchFont(f);
      total += r.mb;
      console.log(`✅ ${f.family}：${r.files} 個分片，${r.mb.toFixed(1)} MB${r.license ? '' : '（⚠️ 授權檔沒抓到，請手動補 OFL.txt）'}`);
    }
    const p = await fetchPreview(f);
    previewKb += p.kb;
    console.log(`✅ ${f.family} 預覽：${p.kb.toFixed(1)} KB`);
  } catch (e) {
    fail++;
    console.log(`❌ ${f.family}：${e.message}`);
  }
}
writePreviewsCss();
console.log(`合計 ${total.toFixed(1)} MB、預覽 ${previewKb.toFixed(0)} KB${fail ? `，${fail} 個失敗` : ''}`);
process.exit(fail ? 1 : 0);
}
