// iDing 愛點餐: mostly breakfast shops' own ordering pages. Its own list of
// shops, then each shop's page data and menu.
import { daysIn, parsed, spotOf, type Hours, type Source } from '../shop.ts';

const SITE = 'https://iding.tw';
// Public city centres to list round; the list answers by distance.
const ROUND = [[25.0478, 121.517], [24.9891, 121.3137], [24.1655, 120.6734], [22.9971, 120.2126], [22.6314, 120.3019], [23.9927, 121.601]];

export const idingHours = (rows: any[]): Hours[] =>
  (rows ?? []).flatMap((r: any) => (r.hour ?? []).flatMap((t: string) => {
    const m = t.match(/(\d\d:\d\d)\s*~\s*(\d\d:\d\d)/);
    return m ? [{ days: daysIn(r.weekday), start: m[1], end: m[2] }] : [];
  }));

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
    const m = await h.ask(`${SITE}/api/stores/menus?identifier=${id}&order_type=0`);
    if (m.status === 400) return { id, at, url, gone: true };
    if (m.state !== 'ok') return null;
    const q = d.app_settings?.QrCode ?? {};
    return {
      id, at, url,
      name: d.name,
      address: [q.City, q.District, q.Address].filter(Boolean).join(''),
      spot: spotOf(d.lat, d.lng),
      takeout: (d.order_types ?? []).includes(0),
      dineIn: (d.order_types ?? []).includes(1),
      delivery: (d.order_types ?? []).includes(2),
      hours: idingHours(d.business_hour?.store),
      ...idingAway(d),
      menu: idingMenu(parsed(m.body))
    };
  }
};
