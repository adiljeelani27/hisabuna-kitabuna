// Copies the vendor libraries and fonts from node_modules into www/ as local files.
// Run with: node scripts/copy-vendor.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nm = path.join(root, 'node_modules');
const vendor = path.join(root, 'www', 'vendor');
const fonts = path.join(root, 'www', 'fonts');

const copies = [
  // ExcelJS UMD build (needed for cell styles, fills and formulas)
  [path.join(nm, 'exceljs', 'dist', 'exceljs.min.js'), path.join(vendor, 'exceljs.min.js')],
  // jsPDF UMD build + autoTable plugin
  [path.join(nm, 'jspdf', 'dist', 'jspdf.umd.min.js'), path.join(vendor, 'jspdf.umd.min.js')],
  [path.join(nm, 'jspdf-autotable', 'dist', 'jspdf.plugin.autotable.min.js'), path.join(vendor, 'jspdf.plugin.autotable.min.js')],
];

// Jost woff2 for the app (weights used by the design)
for (const weight of [400, 500, 600, 700]) {
  copies.push([
    path.join(nm, '@fontsource', 'jost', 'files', `jost-latin-${weight}-normal.woff2`),
    path.join(fonts, `jost-${weight}.woff2`),
  ]);
}

for (const dir of [vendor, fonts]) fs.mkdirSync(dir, { recursive: true });

let ok = true;
for (const [from, to] of copies) {
  if (!fs.existsSync(from)) {
    console.error(`MISSING: ${path.relative(root, from)}`);
    ok = false;
    continue;
  }
  fs.copyFileSync(from, to);
  console.log(`copied ${path.relative(root, from)} -> ${path.relative(root, to)}`);
}

if (!ok) process.exit(1);
console.log('vendor copy complete');
