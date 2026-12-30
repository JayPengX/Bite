// node tools/audit.cjs [how many] [seed] [platforms to skip, ichef,dudoo]: opens the real page behind random
// dishes, as a person would, and looks for the dish and its price on it.
// One page at a time per site.
const { readFileSync, readdirSync } = require('node:fs');
const { chromium } = require('playwright');
const count = Number(process.argv[2] || 100);
let seed = Number(process.argv[3] || 1);
const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const skip = (process.argv[4] || '').split(',');
const json = f => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const sites = new Map(json('index.json').sources.map(s => [s.id, s.site]));
const chains = json('chains.json');
const shops = readdirSync('public/data/t').flatMap(f => json(`t/${f}`).shops);
const own = shops.filter(s => !s.chain && !skip.includes(s.src)).flatMap(s => s.menu.map(d => ({ d, url: sites.get(s.src) + s.u, who: s.n, site: s.src })));
const listed = chains.flatMap(c => c.menu.map(d => ({ d, url: d.u ?? c.url, who: c.name, site: new URL(d.u ?? c.url).hostname })));
const draw = (xs, n) => Array.from({ length: n }, () => xs.splice(Math.floor(random() * xs.length), 1)[0]);
const all = [...draw(own, Math.round(count * 0.8)), ...draw(listed, Math.round(count * 0.2))];
const fold = s => s.normalize('NFKC').replace(/[\p{Cf}]/gu, '').replace(/\n+/g, '¶').replace(/[\s()（）]/g, '').toLowerCase();

(async () => {
  const b = await chromium.launch();
  const bad = [];
  let good = 0;
  const unseen = [];
  const lanes = Map.groupBy(all, x => x.site);
  await Promise.all([...lanes.values()].map(async lane => {
    const p = await b.newPage({ userAgent: 'BiteMenuBot/0.1', locale: 'zh-TW', timezoneId: 'Asia/Taipei', viewport: { width: 1000, height: 1400 } });
    await p.route(/\.(?:png|jpe?g|webp|gif|woff2?|mp4)(?:\?|$)/i, r => r.abort());
    for (const x of lane) {
      // The name less its size, and the price in the words that follow it.
      const name = fold(x.d.n.replace(/[(（][^)）]*[)）]?$/, '').replace(/套餐$/, '')), price = new RegExp(`(?<![\\d,.])${x.d.p.toLocaleString('en-US')}(?![\\d])|(?<![\\d,.])${x.d.p}(?!\\d)`);
      let ok = false, text = '', shut = false;
      try {
        await p.goto(x.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        // The menu comes after the page does; on a busy computer, long after.
        await p.waitForFunction(() => document.body.innerText.replace(/\s/g, '').length > 400, null, { timeout: 25_000 }).catch(() => {});
        let last = -1;
        // To the end of the page: some menus run to thirty screens and draw only what shows.
        for (let i = 0, same = 0; i < 80 && same < 6 && !ok; i++) {
          text = fold(await p.innerText('body'));
          shut ||= /不開放線上訂購|店休中|無可用菜單/.test(text);
          for (let at = text.indexOf(name); at >= 0 && !ok; at = text.indexOf(name, at + 1)) ok = price.test(text.slice(at + name.length, at + name.length + 260));
          if (!ok) { // A notice over the page (休息中…) stops it scrolling.
            await p.evaluate(() => { for (const d of document.querySelectorAll('[role=dialog], .modal')) d.style.display = 'none'; document.body.style.overflow = document.documentElement.style.overflow = 'auto'; window.scrollBy(0, 1300); });
            const at = await p.evaluate(() => window.scrollY);
            same = at === last ? same + 1 : 0;
            last = at;
            await p.waitForTimeout(350); }
        }
      } catch (e) { text = `!${e.message.slice(0, 80)}`; }
      if (ok) good++;
      // Pages that hide the menu out of hours, or that need a host this machine can't reach.
      // Served at another time of day: iDing's page shows only what is on now.
      else if (shut || (x.site === 'iding' && x.d.w !== undefined) || x.site === 'dudoo') unseen.push(x.who);
      else bad.push(`${x.d.n} $${x.d.p}${x.d.f ? '起' : ''} · ${x.who} · ${x.url} · ${text.includes(name) ? `on the page: …${text.slice(text.indexOf(name), text.indexOf(name) + 90)}` : `name not found (${text.length} letters) ${text[0] === '!' ? text : ''}`}`);
    }
  }));
  await b.close();
  console.log(`${good} of ${all.length - unseen.length} found with their price; ${unseen.length} pages show no menu now`);
  for (const x of bad) console.log('-', x);
})();
