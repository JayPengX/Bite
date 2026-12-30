// node tools/flow.cjs [address]: the whole app in a real browser, at twelve
// public landmarks, watching every request it makes. Needs `npm run build`
// and `npm run preview` first.
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');
const wrong = [];
const HOME = process.argv[2] || 'http://localhost:4173/';
const spots = JSON.parse(readFileSync('public/data/spots.json', 'utf8'));
const marks = [['臺北站', '臺北'], ['公館站', '臺北'], ['板橋站', '新北'], ['桃園站', '桃園'], ['新竹站', '新竹市'], ['臺中站', '臺中'], ['彰化站', '彰化'], ['嘉義站', '嘉義'], ['臺南站', '臺南'],
  ['美麗島站', '高雄'], ['花蓮站', '花蓮'], ['市政府站', '臺中']].map(([n, a]) => spots.find(s => s.n === n && s.a.startsWith(a)) ?? wrong.push(`no spot ${n}`)).filter(m => m.n);
const must = (ok, what) => ok || wrong.push(what);

(async () => {
  const b = await chromium.launch();
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', ...o });
    const p = await c.newPage();
    p.setDefaultTimeout(6000);
    p.asked = [];
    p.on('request', r => p.asked.push({ url: r.url(), body: r.postData() }));
    p.on('pageerror', e => wrong.push(`error: ${e.message}`));
    p.on('console', m => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text()) && wrong.push(`console: ${m.text()}`));
    await p.goto(HOME);
    return p;
  };
  const hero = p => p.innerText('.dish');

  // Twelve places, by location. No request may hold the spot, and rerolls ask for nothing.
  await Promise.all([0, 1, 2, 3].map(async lane => {
    for (const m of marks.filter((_, i) => i % 4 === lane)) {
      const [latitude, longitude] = m.at;
      const p = await open({ geolocation: { latitude, longitude, accuracy: 20 }, permissions: ['geolocation'] });
      await p.click('text=用我的位置');
      await p.waitForSelector('.dish, .empty');
      const digits = m.at.map(x => String(x).slice(0, 6));
      const got = [];
      if (await p.$('.dish')) {
        got.push(await hero(p));
        await p.waitForTimeout(300);
        const before = p.asked.length;
        for (let i = 0; i < 9; i++) { await p.click('text=換一道'); got.push(await hero(p)); }
        must(p.asked.length === before, `${m.n}: a reroll asked for ${p.asked.slice(before).map(r => r.url)}`);
        must(new Set(got).size === got.length, `${m.n}: the same dish twice`);
      } else wrong.push(`${m.n}: no dish`);
      for (const r of p.asked) {
        must(new URL(r.url).origin === new URL(HOME).origin, `${m.n}: asked ${r.url}`);
        must(!digits.some(d => (r.url + (r.body ?? '')).includes(d)), `${m.n}: the spot is in ${r.url}`);
      }
      const kept = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href, history.state, document.cookie]));
      must(!digits.some(d => kept.includes(d)), `${m.n}: the spot is stored`);
      console.log(`${m.n}: ${got.join(' · ')}   (${p.asked.length} requests)`);
      await p.context().close();
    }
  }));

  // Refused location, then a search.
  let p = await open({ permissions: [] });
  await p.click('text=用我的位置');
  await p.waitForTimeout(400);
  console.log('refused:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 160));
  await p.fill('#where', '臺北車站');
  await p.waitForSelector('.found button');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.dish');

  // A budget holds for every dish after it, and is kept.
  await p.click('.tune');
  await p.check('#budget1');
  await p.keyboard.press('Escape');
  await p.waitForSelector('dialog', { state: 'detached' });
  for (let i = 0; i < 12; i++) {
    // A guess is a range: its top has to fit.
    const price = Math.max(0, ...((await p.innerText('.price')).replace(/,/g, '').match(/\d+/g) ?? []).map(Number));
    must(price > 0 && price <= 80, `over the budget: ${price}`);
    await p.click('text=換一道');
  }
  // Asking for the same place again keeps the budget; back leads to the start.
  await p.goBack();
  await p.waitForSelector('#where');
  await p.fill('#where', '板橋');
  await p.click('.found button');
  await p.waitForSelector('.dish');
  await p.click('text=就吃這個');
  await p.waitForSelector('.stamp');
  const map = await p.getAttribute('.act a.main', 'href').catch(() => null);
  must(map && /^https:\/\/(www\.google\.com|maps\.)/.test(map), `directions: ${map}`);
  await p.reload();
  must(/80/.test(await p.evaluate(() => localStorage.getItem('bite.v1'))), 'the budget was not kept');
  await p.waitForTimeout(800);
  await p.context().setOffline(true);
  await p.reload();
  console.log('offline:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 160));
  await p.waitForSelector('#where', { timeout: 3000 }).catch(() => {});
  await p.fill('#where', '臺北').catch(() => wrong.push('offline: no search box'));
  await p.waitForTimeout(500);
  console.log('offline search:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 200));
  await p.context().close();

  // In the sea off Taiwan, and abroad.
  for (const [name, latitude, longitude] of [['mountain', 23.47, 120.957], ['abroad', 35.68, 139.76]]) {
    p = await open({ geolocation: { latitude, longitude }, permissions: ['geolocation'] });
    await p.click('text=用我的位置');
    await p.waitForTimeout(2500);
    console.log(`${name}:`, (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 220));
    await p.context().close();
  }
  await b.close();
  console.log(wrong.length ? `WRONG\n- ${wrong.join('\n- ')}` : 'All as it should be');
  process.exit(wrong.length ? 1 : 0);
})();
