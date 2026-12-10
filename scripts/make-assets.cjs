// Generates the Android launcher icons and splash screens with the Cashbook
// identity (cream background, lime block, CASHBOOK wordmark) using headless
// Chrome as the renderer. No external services.
// Run with: node scripts/make-assets.cjs
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const CREAM = '#FAEED8';
const LIME = '#E5F489';
const INK = '#1E1B16';

const fontB64 = fs.readFileSync(path.join(ROOT, 'www', 'fonts', 'jost-700.woff2')).toString('base64');

function svg({ w, h, bg = CREAM, circle = false, contentRatio = 0.66 }) {
  const cx = w / 2;
  const cy = h / 2;
  const cw = Math.min(w, h) * contentRatio;      // safe content width
  const textLength = cw * 0.86;
  const fontSize = cw * 0.17;
  const blockW = textLength + cw * 0.10;
  const blockH = fontSize * 1.55;
  const rx = blockH * 0.18;
  const clip = circle
    ? `<clipPath id="c"><circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) / 2}"/></clipPath>`
    : '';
  const groupOpen = circle ? '<g clip-path="url(#c)">' : '<g>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>${clip}</defs>
  ${groupOpen}
  ${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}
  <rect x="${cx - blockW / 2}" y="${cy - blockH / 2}" width="${blockW}" height="${blockH}" rx="${rx}" fill="${LIME}"/>
  <text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central"
        font-family="Jost" font-weight="700" font-size="${fontSize}"
        fill="${INK}" letter-spacing="${fontSize * 0.02}"
        textLength="${textLength}" lengthAdjust="spacingAndGlyphs">CASHBOOK</text>
  </g>
</svg>`;
}

function htmlFor(svgMarkup) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Jost'; font-weight: 700; src: url(data:font/woff2;base64,${fontB64}) format('woff2'); }
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    svg { display: block; }
  </style></head><body>${svgMarkup}</body></html>`;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cashbook-assets-'));

function render(name, { w, h, transparent = false, ...rest }) {
  const htmlPath = path.join(tmp, `${name}.html`);
  const outPath = path.join(tmp, `${name}.png`);
  fs.writeFileSync(htmlPath, htmlFor(svg({ w, h, bg: transparent ? '' : CREAM, ...rest })));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--window-size=${w},${h}`,
    `--user-data-dir=${path.join(tmp, 'profile')}`,
    `--screenshot=${outPath}`,
    `file:///${htmlPath.replaceAll('\\', '/')}`,
  ];
  if (transparent) args.push('--default-background-color=00000000');
  const res = spawnSync(CHROME, args, { encoding: 'utf8' });
  if (res.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`render failed for ${name}: ${res.stderr || res.stdout}`);
  }
  return outPath;
}

function save(name, spec, destDir, destName) {
  const png = render(name, spec);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(png, path.join(destDir, destName));
  console.log(`  ${path.relative(ROOT, path.join(destDir, destName))} (${spec.w}x${spec.h})`);
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

console.log('launcher icons:');
for (const [d, scale] of Object.entries(densities)) {
  const dir = path.join(RES, `mipmap-${d}`);
  const s = Math.round(48 * scale);
  save(`icon-${d}`, { w: s, h: s, contentRatio: 0.8 }, dir, 'ic_launcher.png');
  save(`icon-round-${d}`, { w: s, h: s, circle: true, contentRatio: 0.8 }, dir, 'ic_launcher_round.png');
  const f = Math.round(108 * scale);
  save(`icon-fg-${d}`, { w: f, h: f, transparent: true, contentRatio: 0.5 }, dir, 'ic_launcher_foreground.png');
}

console.log('splash screens:');
const splashes = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320], ['drawable-land-hdpi', 800, 480], ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960], ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480], ['drawable-port-hdpi', 480, 800], ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600], ['drawable-port-xxxhdpi', 1280, 1920],
];
for (const [dir, w, h] of splashes) {
  save(`splash-${dir}`, { w, h, contentRatio: 0.6 }, path.join(RES, dir), 'splash.png');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('assets done');
