// iDing 愛點餐: mostly breakfast shops' own ordering pages. Its own list of
// shops, then each shop's page data and menu.
import { allDay, daysIn, parsed, spotOf, type Hours, type Source } from '../shop.ts';

const SITE = 'https://iding.tw';
// Public city centres to list round; the list answers by distance.
const ROUND = [[25.0478, 121.517], [24.9891, 121.3137], [24.1655, 120.6734], [22.9971, 120.2126], [22.6314, 120.3019], [23.9927, 121.601]];

export const idingHours = (rows: any[]): Hours[] =>
  (rows ?? []).flatMap((r: any) => (r.hour ?? []).flatMap((t: string) => {
    const m = t.match(/(\d\d:\d\d)\s*~\s*(\d\d:\d\d)/);
    return m ? [{ days: daysIn(r.weekday), start: m[1], end: m[2] }] : [];
  }));

// Door hours never set: the takeaway or dine-in hours are the real ones.
export const idingOpen = (hours: any): Hours[] => {
  const [door, ...ways] = ['store', 'to_go', 'dine_in'].map(k => idingHours(hours?.[k]));
  return door.some(allDay) ? ways.find(w => w.some(h => !allDay(h))) ?? door : door;
};

// A holiday the shop has posted (10/27–05/31 臨時店休), while it is on.
export const idingAway = (d: any): { until?: string } => {
  const ends = (d?.is_holiday ? d.holiday ?? [] : []).filter((x: any) => x.type === 'TemporaryHoliday').map((x: any) => Date.parse(x.expire_time)).filter(Number.isFinite);
  return ends.length ? { until: new Date(Math.max(...ends) + 8 * 3_600_000).toISOString().slice(0, 10) } : {};
};

// Opening hours are posted, but takeaway, dine-in and delivery are all off every
// day. Closed or only gone from iDing, its page shows no menu to check a price on.
export const idingShut = (hours: any): boolean => {
  const ways = Object.entries(hours ?? {}).filter(([k]) => k !== 'store').map(([, rows]) => idingHours(rows as any[]));
  return ways.length > 0 && ways.every(w => !w.length);
};

export const idingMenu = (m: any) => {
  const d = m?.data ?? m;
  const area = new Map((d?.categories ?? []).map((c: any) => [c.index, c]));
  const out = new Map<string, any[]>();
  for (const e of d?.entrees ?? []) {
    const c: any = area.get(e.category_index);
    if (!c || c.hidden || c.disabled || e.hidden || e.disabled || e.store_only || e.combo_only || e.delivery_platform_item) continue;
    out.set(c.name, [...(out.get(c.name) ?? []), { name: e.name, price: Number(e.price) }]);
  }
  return [...out].map(([name, items]) => ({ name, items }));
};

const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
type Menu = ReturnType<typeof idingMenu>;

/** Some shops swap menus through the day, and the page gives one moment's. Asks
 *  as each opening starts and ends, and at noon in a long day, then closes in on any change. */
export async function throughTheDay(hours: Hours[], day: number, at: (time: string) => Promise<Menu | null>): Promise<(Menu[number] & { h?: Hours[] })[] | null> {
  const open = hours.filter(h => h.days.includes(day)).map(h => [mins(h.start), mins(h.end) || 1440]).filter(([s, e]) => e - s >= 60).sort((a, b) => a[0] - b[0]);
  const seen: { t: number; menu: Menu; key: string }[] = [];
  const ask = async (t: number) => {
    const menu = await at(clock(t));
    if (!menu) return null;
    const p = { t, menu, key: menu.map(c => `${c.name}:${c.items.length}`).join('|') };
    seen.push(p);
    return p;
  };
  const parts: [number, number, Menu][] = [];
  for (const [s, e] of open) {
    const marks = [...new Set([s + 15, ...(e - s > 600 && s + 60 < 720 && e - 60 > 720 ? [720] : []), e - 30])];
    let from = s, last = await ask(marks[0]);
    if (!last) return null;
    for (const m of marks.slice(1)) {
      const now = await ask(m);
      if (!now) return null;
      if (now.key !== last.key) {
        let a = last.t, b = now.t;
        while (b - a > 15) {
          const mid = await ask(Math.round((a + b) / 30) * 15);
          if (!mid) return null;
          if (mid.t <= a || mid.t >= b) break;
          if (mid.key === last.key) a = mid.t; else b = mid.t;
        }
        parts.push([from, b, last.menu]);
        from = b;
      }
      last = now;
    }
    parts.push([from, e, last.menu]);
  }
  if (!parts.length) return null;
  // The same all day: nothing to say about when.
  if (new Set(seen.map(p => p.key)).size === 1) return parts[0][2];
  const out = new Map<string, Menu[number] & { h: Hours[] }>();
  for (const [s, e, menu] of parts)
    for (const c of menu) {
      const k = `${c.name}:${c.items.map(i => i.name + i.price).join()}`;
      const w = { days: [1, 2, 3, 4, 5, 6, 7], start: clock(s), end: clock(e % 1440) };
      const had = out.get(k)?.h ?? [], last = had.at(-1);
      if (last?.end === w.start) last.end = w.end;
      else out.set(k, { ...c, h: [...had, w] });
    }
  return [...out.values()];
}

export const iding: Source = {
  id: 'iding',
  name: 'iDing 愛點餐',
  hosts: ['iding.tw'],
  gapMs: 600,
  async list(h, linked) {
    const ids = new Set(linked.flatMap(u => u.match(/iding\.tw\/stores?\/([0-9a-f]{8})/)?.[1] ?? []));
    for (const [lat, lng] of ROUND)
      for (let page = 1, last = 1; page <= last && page <= 12; page++) {
        const a = await h.ask(`${SITE}/api/main/all?lat=${lat}&lng=${lng}&page=${page}&per_page=100&sort=distance&url=%2Fapi%2Fv2%2Fiding%2Fstores`);
        const j = parsed(a.body);
        for (const s of j?.results ?? []) ids.add(s.identifier);
        last = j?.pagination?.last_page ?? 1;
      }
    return [...ids];
  },
  async read(h, id, at) {
    const url = `${SITE}/stores/${id}/menu`;
    const a = await h.ask(`${SITE}/api/stores/${id}`);
    // A shop that has left answers 400 店家錯誤.
    if (a.status === 400 || a.state === 'missing') return { id, at, url, gone: true };
    const d = parsed(a.body);
    if (a.state !== 'ok' || !d) return null;
    if (idingShut(d.business_hour)) return { id, at, url, gone: true };
    const hours = idingOpen(d.business_hour);
    let left = false;
    const one = async (when = '') => {
      const m = await h.ask(`${SITE}/api/stores/menus?identifier=${id}&order_type=0${when}`);
      if (m.status === 400) left = true;
      return m.state === 'ok' ? idingMenu(parsed(m.body)) : null;
    };
    // The next day it is open, tomorrow at the earliest, so no hour has passed.
    const days = [1, 2, 3, 4, 5, 6, 7].map(n => new Date(Date.parse(at) + n * 86_400_000));
    const next = days.find(x => hours.some(r => r.days.includes(x.getUTCDay() || 7)));
    const menu = (next && await throughTheDay(hours, next.getUTCDay() || 7, t => one(`&target_time=${next.toISOString().slice(0, 10)}+${t}`))) || await one();
    if (left) return { id, at, url, gone: true };
    if (!menu) return null;
    const q = d.app_settings?.QrCode ?? {};
    return {
      id, at, url,
      name: d.name,
      address: [q.City, q.District, q.Address].filter(Boolean).join(''),
      spot: spotOf(d.lat, d.lng),
      takeout: (d.order_types ?? []).includes(0),
      dineIn: (d.order_types ?? []).includes(1),
      delivery: (d.order_types ?? []).includes(2),
      hours,
      ...idingAway(d),
      menu
    };
  }
};
