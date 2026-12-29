// node tools/icons.cjs: public/icon.svg → the PNG sizes phones ask for.
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');
(async () => {
  const svg = readFileSync('public/icon.svg', 'utf8');
  const b = await chromium.launch();
  for (const [name, size, square] of [['icon-180', 180, true], ['icon-192', 192, false], ['icon-512', 512, false], ['icon-mask', 512, true]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${square ? svg.replace('rx="112" ', '') : svg}`);
    await p.screenshot({ path: `public/${name}.png`, omitBackground: true });
  }
  await b.close();
})();
