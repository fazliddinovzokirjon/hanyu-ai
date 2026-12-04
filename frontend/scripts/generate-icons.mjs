// Renders the HanYu AI app icons to PNG with the preinstalled Playwright Chromium.
// Output is committed to public/icons so normal builds do not need a browser.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/icons');

const svg = (size, { maskable }) => {
  // Maskable icons keep the glyph inside the 80% safe zone and fill the whole square.
  const radius = maskable ? 0 : size * 0.22;
  const glyph = size * (maskable ? 0.46 : 0.58);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d9433f"/><stop offset="1" stop-color="#a8231f"/></linearGradient></defs>
    <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
    <circle cx="${size * 0.78}" cy="${size * 0.22}" r="${size * (maskable ? 0.05 : 0.07)}" fill="#f6c453"/>
    <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle"
      font-family="WenQuanYi Zen Hei, Noto Sans SC, sans-serif" font-weight="700"
      font-size="${glyph}" fill="#fffaf2">汉</text>
  </svg>`;
};

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
  { file: 'favicon-32.png', size: 32, maskable: false },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(t.size, t)}</body></html>`);
  await page.screenshot({ path: path.join(outDir, t.file), omitBackground: true, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  console.log('wrote', t.file);
}
await browser.close();
