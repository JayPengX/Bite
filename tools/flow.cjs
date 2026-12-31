// node tools/flow.cjs [address] [folder for screenshots]: the whole app in a real
// browser, at twelve public landmarks, watching every request it makes.
// Needs `npm run build` and `npm run preview` first. The clock is set to noon.
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');
const HOME = process.argv[2] || 'http://localhost:4173/', SHOTS = process.argv[3];
const SIDE = /^(?:便當|排骨|雞腿|滷味|豆腐)$/;
const wrong = [], must = (ok, what) => ok || wrong.push(what);
const spots = JSON.parse(readFileSync('data/spots.json', 'utf8'));
const marks = [['臺北站', '臺北'], ['公館站', '臺北'], ['板橋站', '新北'], ['桃園站', '桃園'], ['新竹站', '新竹市'], ['臺中站', '臺中'], ['彰化站', '彰化'], ['嘉義站', '嘉義'], ['臺南站', '臺南'],
  ['美麗島站', '高雄'], ['花蓮站', '花蓮'], ['市政府站', '臺中']].map(([n, a]) => spots.find(s => s.n === n && s.a.startsWith(a)) ?? wrong.push(`no spot ${n}`)).filter(m => m.n);

(async () => {
  const b = await chromium.launch();
  const open = async ({ time = '2027-01-06T12:00:00+08:00', ...o } = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', ...o });
    const p = await c.newPage();
    await p.clock.install({ time: new Date(time) });
    p.setDefaultTimeout(8000);
    p.asked = [];
    // A photo is asked of Google, 900 a month for everyone: never here, on the live site either.
    const PHOTO = '/api/bite/photo';
    await p.route(`**${PHOTO}`, r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"NO_PHOTO"}' }));
    p.on('request', r => (r.url().endsWith(PHOTO) ? must(Object.keys(r.postDataJSON()).sort().join() === 'at,id,n' && r.postDataJSON().at.join() !== (o.geolocation ? [o.geolocation.latitude, o.geolocation.longitude].join() : ''), `a photo asked with ${r.postData()}`) : p.asked.push(r.url() + (r.postData() ?? ''))));
    p.on('pageerror', e => wrong.push(`error: ${e.message}`));
    p.on('console', m => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text()) && wrong.push(`console: ${m.text()}`));
    await p.goto(HOME);
    return p;
  };
  const at = m => ({ geolocation: { latitude: m.at[0], longitude: m.at[1], accuracy: 20 }, permissions: ['geolocation'] });
  const name = p => p.innerText('.name'), kind = p => p.innerText('.kind');
  const away = async p => { const t = await p.innerText('.shop'); const m = /直線 ([\d.]+) (公尺|公里)/.exec(t); return +m[1] * (m[2] === '公里' ? 1000 : 1); };
  const shot = async (p, n) => SHOTS && (await p.waitForTimeout(350), p.screenshot({ path: `${SHOTS}/${n}.png` }));
  const tap = (p, t) => p.click(`.why button:has-text("${t}")`);

  // By location: rerolls ask for nothing and never repeat, and the spot goes nowhere.
  const lane = async i => {
    for (const m of marks.filter((_, k) => k % 4 === i)) {
      const p = await open(at(m)), got = [];
      await p.click('text=用我的位置');
      await p.waitForSelector('.name');
      got.push(await name(p));
      must(!(await p.$('.slip .dish')) && (await p.$('.till button')), `${m.n}: a drawing for a shop, or no hours`);
      const before = p.asked.length;
      for (let k = 0; k < 9; k++) { await p.click('.act .main'); got.push(await name(p)); }
      must(p.asked.length === before, `${m.n}: a reroll asked for ${p.asked.slice(before)}`);
      must(new Set(got).size === got.length, `${m.n}: the same shop twice`);
      const digits = m.at.map(v => String(v).slice(0, 6));
      const kept = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href, history.state, document.cookie]));
      for (const r of [...p.asked, kept]) must(!digits.some(d => r.includes(d)), `${m.n}: the spot is in ${r}`);
      must(p.asked.every(r => r.startsWith(new URL(HOME).origin)), `${m.n}: asked another site`);
      console.log(`${m.n}: ${got.join(' · ')}`);
      await p.context().close();
    }
  };

  // The photo, Google's part played here: by itself, one ask a shop looked at, told the shop and never the spot.
  const photo = async () => {
    const m = marks[5], p = await open(at(m)), told = [];
    let say = { status: 200, contentType: 'image/svg+xml', headers: { 'X-Photo-By': encodeURIComponent('["示範客人",""]') }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#c96"/></svg>' };
    await p.route('**/api/bite/photo', r => (told.push(r.request().postDataJSON()), r.fulfill(say)));
    await p.click('text=用我的位置');
    await p.waitForSelector('.name');
    for (let i = 0; i < 5; i++) await p.click('.act .main');
    must(!told.length, 'a photo of a shop flicked past');
    await p.waitForSelector('.pic img');
    must(await p.waitForFunction(() => document.querySelector('.pic img').naturalWidth > 0).catch(() => 0), 'the photo is not shown');
    must(/示範客人・Google Maps/.test(await p.innerText('.by')), `the photo's line: ${await p.innerText('.by')}`);
    await shot(p, 'photo');
    must(told.length === 1 && told[0].n === (await name(p)) && Object.keys(told[0]).sort().join() === 'at,id,n' && !m.at.every((v, i) => told[0].at[i] === v), `told ${JSON.stringify(told)}`);
    for (const [status, code, words] of [[404, 'NO_PHOTO', ''], [502, 'PHOTO_FAILED', '再試一次'], [429, 'CAP_REACHED', '用完了']]) {
      say = { status, contentType: 'application/json', body: JSON.stringify({ code }) };
      const n = told.length;
      await p.click('.act .main');
      await p.waitForSelector('.pic.waiting');
      await p.waitForSelector('.pic.hung, .pic.bare', { state: 'attached' });
      must(told.length === n + 1 && (await p.innerText('.by').catch(() => '')).includes(words), `${code}: ${await p.innerText('.by').catch(() => '')}`);
    }
    // Used up: nothing more is asked.
    const n = told.length;
    await p.click('.act .main');
    await p.waitForTimeout(900);
    must(told.length === n && !(await p.$('.pic.waiting')), 'asked after the last one');
    await p.context().close();
  };

  // Delivery: only the apps a shop is on, at its own page, or a search when several share its name.
  const orders = async () => {
    const m = marks[5], p = await open({ ...at(m), permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] }), seen = { own: 0, search: 0, none: 0 };
    await p.click('text=用我的位置');
    await p.waitForSelector('.name');
    for (let i = 0; i < 40 || (!(seen.own && seen.none) && i < 200); i++) {
      for (const [app, own, search] of [['Uber Eats', /^https:\/\/www\.ubereats\.com\/tw\/store\/[^/]+\/[\w-]{22}$/, /^https:\/\/www\.ubereats\.com\/tw\/search\?q=/], ['foodpanda', /^https:\/\/www\.foodpanda\.com\.tw\/restaurant\/[a-z0-9]{4}\/[\w-]+$/, /^https:\/\/www\.foodpanda\.com\.tw\/restaurants\/new\?lat=/]]) {
        const a = p.locator(`.order a[aria-label*="${app}"]`);
        if (!(await a.count())) { seen.none++; continue; }
        const to = await a.getAttribute('href'), says = await a.getAttribute('aria-label');
        must(says.includes('訂這家') ? own.test(to) : search.test(to), `${app}: ${says} ${to}`);
        seen[says.includes('訂這家') ? 'own' : 'search']++;
      }
      must(!(await p.$('.order:not(:has(a))')), 'delivery with no app');
      await p.click('.act .main');
    }
    must(seen.own && seen.none, `delivery links: ${JSON.stringify(seen)}`);
    console.log(`delivery: ${seen.own} to the shop's own page, ${seen.search} to a search, ${seen.none} not there`);
    await p.context().close();
  };

  // Each reason, from the search box on.
  const reasons = async () => {
    const p = await open({ permissions: [] });
    await p.click('text=用我的位置');
    await p.waitForSelector('.notice');
    await shot(p, 'denied');
    await p.fill('#where', '臺中車站');
    await p.waitForSelector('.found button');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.name');
    await shot(p, 'shop');
    for (let i = 0; i < 20 && (await away(p)) <= 300; i++) await p.click('.act .main');
    const was = await away(p);
    await tap(p, '太遠');
    for (let i = 0; i < 5; i++) { must((await away(p)) < was, `太遠, and then ${await away(p)} after ${was}`); await p.click('.act .main'); }
    await p.click('.out button');
    for (let i = 0; i < 20 && (await kind(p)) === '餐廳'; i++) await p.click('.act .main');
    const no = await kind(p);
    await tap(p, '不想吃');
    for (let i = 0; i < 12; i++) { must((await kind(p)) !== no, `${no} again`); await p.click('.act .main'); }
    await shot(p, 'steered');
    // More of the same: every one shares its kind or a food, till that is undone.
    await p.click('.out button');
    const facts = async () => [await kind(p), ...(await p.locator('.wall span').allTextContents())];
    for (let i = 0; i < 20 && (await facts()).length < 3; i++) await p.click('.act .main');
    const want = await facts(), model = await name(p);
    await tap(p, '想吃同一種');
    for (let i = 0; i < 6; i++) { const f = await facts(); must(f[0] === want[0] || f.slice(1).some(x => !SIDE.test(x) && want.slice(1).some(y => x.includes(y) || y.includes(x))), `like ${model} (${want}): ${f}`); must((await name(p)) !== model, 'the same one again'); await p.click('.act .main'); }
    must(!(await p.$('.why button:has-text("想吃同一種")')) && (await p.innerText('.out')).includes('像'), 'what was asked for is not shown');
    await shot(p, 'alike');
    await p.click('.out button');
    must(!(await p.$('.out')), 'not undone');
    const gone = await name(p);
    await tap(p, '不要再推薦');
    const eaten = await name(p);
    await tap(p, '最近吃過');
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('bite.v2')));
    must(Object.values(kept.off).some(o => o.n === gone && o.why === 'never') && kept.ate[0].n === eaten, `not kept: ${JSON.stringify(kept)}`);
    // Chosen, then shut: the nearest, from that door, and the shut one is off the list.
    const chosen = await name(p);
    await p.click('text=就吃這家');
    await p.waitForSelector('.stamp');
    must(/^https:\/\/www\.google\.com\/maps\?cid=\d+$/.test(await p.getAttribute('.act a.main', 'href')), 'directions');
    await shot(p, 'taken');
    await p.reload();
    await p.click('text=沒開，換一家');
    await p.waitForSelector('.why');
    must((await name(p)) !== chosen && (await away(p)) < 1000, `after a shut door: ${await name(p)}, ${await away(p)}`);
    await shot(p, 'rescue');
    const then = await p.evaluate(() => JSON.parse(localStorage.getItem('bite.v2')));
    must(Object.values(then.off).some(o => o.n === chosen && o.why === 'shut') && !then.ate.some(a => a.n === chosen) && !then.going, 'the shut shop still counts as eaten');
    // Round the table: what two crossed out stays out.
    await p.click('text=一起選');
    const first = await p.innerText('.cross label:nth-child(1)');
    await p.check('.cross label:nth-child(1) input');
    await shot(p, 'together');
    await p.click('text=傳給下一位');
    must(!(await p.innerText('.cross')).includes(first), 'the next person sees what the last crossed out');
    const second = await p.innerText('.cross label:nth-child(1)');
    await p.check('.cross label:nth-child(1) input');
    await p.click('text=選好了');
    for (let i = 0; i < 12; i++) { must(![first, second].includes(await kind(p)), `crossed out, and still ${await kind(p)}`); await p.click('.act .main'); }
    // The budget holds and is kept; the place's name leads to the start.
    await p.click('.pill');
    await p.check('#budget1');
    await shot(p, 'filters');
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog', { state: 'detached' });
    for (let i = 0; i < 8; i++) { must(/\$200 以內/.test(await p.innerText('.facts')), `over the budget: ${await p.innerText('.facts')}`); await p.click('.act .main'); }
    await p.click('.place');
    await p.click('text=我的紀錄');
    await shot(p, 'record');
    const rows = await p.locator('.rows li').count();
    await p.click('.rows button >> nth=0');
    must((await p.locator('.rows li').count()) === rows - 1, 'a row stayed');
    await p.click('text=全部清掉');
    const clear = await p.evaluate(() => JSON.parse(localStorage.getItem('bite.v2')));
    must(clear.want.budget === 200 && !clear.ate.length && !Object.keys(clear.off).length, 'clearing');
    await p.click('text=關於 Bite');
    await p.waitForTimeout(300);
    await shot(p, 'about');
    await p.keyboard.press('Escape');
    await p.context().setOffline(true);
    await p.reload();
    await p.fill('#where', '臺北');
    await p.waitForSelector('.found .none');
    await p.context().close();
  };

  // Breakfast in the morning, and hardly any later: many visits, one pick each.
  const hours = async () => {
    const often = async time => { const p = await open({ ...at(marks[5]), time }); let n = 0;
      for (let i = 0; i < 30; i++) { await p.click('text=用我的位置'); await p.waitForSelector('.name'); if ((await kind(p)) === '早餐・早午餐') n++; await p.goBack(); await p.waitForSelector('.start'); }
      await p.context().close(); return n; };
    const [am, pm] = await Promise.all([often('2027-01-06T07:30:00+08:00'), often('2027-01-06T18:30:00+08:00')]);
    console.log(`breakfast shops of 30: ${am} at 7:30, ${pm} at 18:30`);
    must(am >= 12 && pm <= 4, 'the hour is not in the pick');
  };

  // A place only Google knows, its part played here: told the words and nothing else, kept for next time.
  const find = async () => {
    const p = await open({ permissions: [], hasTouch: true }), told = [], m = marks[5];
    await p.route('**/api/bite/search', r => {
      const b = r.request().postDataJSON();
      told.push(b);
      r.fulfill({ json: b.id ? { at: m.at } : { items: [{ id: 'far', n: '示範高中停車場', a: '示範市', at: [23, 120.2], k: 'place' }, { id: 'demo', n: '示範高中', a: '示範市示範路1號', k: 'place' }] } });
    });
    await p.fill('#where', '臺中');
    await p.waitForSelector('.found button');
    await p.fill('#where', '示');
    await p.waitForTimeout(400);
    must(!told.some(b => b.q === '示'), 'one character was asked');
    await p.fill('#where', '示範高中');
    await p.waitForSelector('.found button:has-text("示範高中")');
    must((await p.locator('.found b').allInnerTexts()).join() === '示範高中,示範高中停車場', `found: ${await p.locator('.found b').allInnerTexts()}`);
    await shot(p, 'found');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.name');
    must(told.at(-1).id === 'demo' && told.every(b => Object.keys(b).every(k => 'qids'.includes(k))) && new Set(told.map(b => b.s)).size === 1, `told ${JSON.stringify(told)}`);
    must((await p.innerText('.place')).trim() === '示範高中', `at ${await p.innerText('.place')}`);
    await p.click('.place');
    await p.waitForSelector('.start');
    await p.focus('#where');
    await p.waitForSelector('.found button');
    must((await p.innerText('.found')).includes('示範高中'), 'not kept');
    // Google's part failing: what the phone knows still stands.
    await p.unroute('**/api/bite/search');
    await p.route('**/api/bite/search', r => r.fulfill({ status: 429, json: { code: 'CAP_REACHED' } }));
    await p.fill('#where', '彰化');
    await p.waitForTimeout(700);
    must((await p.innerText('.found')).includes('彰化站'), 'nothing without Google');
    await p.context().close();
  };

  // Back through the shops seen: the button, the browser's own back and forward, and a thumb.
  const back = async () => {
    const m = marks[5], p = await open({ ...at(m), hasTouch: true });
    const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('bite.v2') ?? '{}'));
    const is = async (n, what) => { const ok = await p.waitForFunction(n => document.querySelector('.name')?.innerText.replace(/\n/g, '') === n.replace(/\n/g, ''), n, { timeout: 3000 }).catch(() => 0); must(ok, `${what}: ${await name(p).catch(() => 'no shop')} and not ${n}`); };
    await p.click('text=用我的位置');
    await p.waitForSelector('.name');
    must(!(await p.$('.told button')), 'a way back from the first');
    const seen = [await name(p)];
    for (let i = 0; i < 3; i++) { await p.click('.act .main'); seen.push(await name(p)); }
    await p.click('text=上一家');
    await is(seen[2], 'the button');
    await p.goBack();
    await is(seen[1], 'the browser’s back');
    await p.goForward();
    await is(seen[2], 'the browser’s forward');
    // What turning one down noted is taken back with it.
    const kindNow = await kind(p);
    await tap(p, '不要再推薦');
    must(Object.keys((await kept()).off).length === 1, 'not noted');
    await p.click('text=上一家');
    await is(seen[2], 'back to one turned down');
    must(!Object.keys((await kept()).off).length, 'still turned down');
    if (kindNow !== '餐廳') { await tap(p, '不想吃'); must(await p.$('.out'), 'not asked'); await p.click('text=上一家'); await is(seen[2], 'back from a kind'); must(!(await p.$('.out')), 'the kind is still ruled out'); }
    const cdp = await p.context().newCDPSession(p);
    const thumb = async (from, to) => { const at = x => [{ x, y: 380 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) }); for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.clock.runFor(200); };
    await thumb(100, 300);
    await is(seen[1], 'a push to the right');
    await thumb(300, 100);
    await is(seen[2], 'a push to the left, to the one after');
    await thumb(150, 185);
    await is(seen[2], 'a small move');
    // Chosen, and thought better of: the same shop, not eaten.
    await p.click('text=就吃這家');
    await p.click('text=再想想');
    await is(seen[2], 'thought again');
    must(!(await kept()).ate.length && (await p.$('.act .main')), 'still eaten');
    await p.click('.place');
    await p.waitForSelector('.start');
    must(!(await p.evaluate(() => history.state)), 'the start is not the start');
    await p.context().close();
  };

  // Morning, night, a mountain, the sea, abroad.
  const edges = async () => {
    const town = marks[5];
    let p = await open({ ...at(town), time: '2027-01-06T08:00:00+08:00' });
    await p.click('text=用我的位置');
    await p.waitForSelector('.name');
    await shot(p, 'morning');
    await p.context().close();
    for (const [n, latitude, longitude, time] of [['town at 3 am', 23.9, 120.69, '2027-01-06T03:00:00+08:00'], ['mountain', 23.47, 120.957], ['abroad', 35.68, 139.76]]) {
      p = await open({ geolocation: { latitude, longitude }, permissions: ['geolocation'], ...(time ? { time } : {}) });
      await p.click('text=用我的位置');
      await p.waitForSelector('.name, .empty, .notice');
      console.log(`${n}:`, (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 170));
      await shot(p, n.replaceAll(' ', '-'));
      await p.context().close();
    }
  };
  const run = (what, f) => f().catch(e => wrong.push(`${what}: ${e.message.split('\n').slice(0, 3).join(' ')}`));
  await Promise.all([...[0, 1, 2, 3].map(i => run(`lane ${i}`, () => lane(i))), run('photo', photo), run('orders', orders), run('hours', hours), run('reasons', reasons), run('edges', edges), run('find', find), run('back', back)]);
  await b.close();
  console.log(wrong.length ? `WRONG\n- ${wrong.join('\n- ')}` : 'All as it should be');
  process.exit(wrong.length ? 1 : 0);
})();
