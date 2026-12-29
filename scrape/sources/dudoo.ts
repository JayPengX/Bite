// 肚肚 (dudoo): restaurants' own ordering pages. The page's own two asks give
// the address, the pin, the hours and the menu; nothing else is kept.
import { parsed, spotOf, type Hours, type Source } from '../shop.ts';

const SITE = 'https://store.dudooeat.com';
const form = { 'content-type': 'application/x-www-form-urlencoded', 'x-requested-with': 'XMLHttpRequest' };

export const dudooMenu = (m: any) => {
  const names = new Map((m?.category ?? []).filter((c: any) => +c.deleted !== 1 && +c.pos_only !== 1).map((c: any) => [String(c.category_id), c.category_name]));
  const prices = new Map<string, any[]>();
  for (const p of m?.price ?? [])
    if (+p.deleted !== 1 && !p.disabled && +p.is_member !== 1) prices.set(String(p.item_id), [...(prices.get(String(p.item_id)) ?? []), p]);
  const out = new Map<string, { name: string; price: number; type?: string }[]>();
  for (const i of m?.item ?? []) {
    const area = names.get(String(i.category_id)) as string | undefined;
    if (area === undefined || +i.deleted === 1 || i.disabled || +i.pos_only === 1) continue;
    for (const p of prices.get(String(i.item_id)) ?? [])
      out.set(area, [...(out.get(area) ?? []), {
        name: p.text ? `${i.item_name}(${p.text})` : i.item_name,
        price: Number(p.price),
        ...(+i.is_set === 1 ? { type: 'combo' } : {})
      }]);
  }
  return [...out].map(([name, items]) => ({ name, items }));
};

export const dudooHours = (rows: any[]): Hours[] => {
  const by = new Map<string, Hours>();
  for (const r of rows ?? []) {
    const start = String(r.startTime).slice(0, 5), end = String(r.endTime).slice(0, 5);
    const h = by.get(start + end) ?? { days: [], start, end };
    if (!h.days.includes(+r.day)) h.days.push(+r.day);
    by.set(start + end, h);
  }
  return [...by.values()];
};

export const dudoo: Source = {
  id: 'dudoo',
  name: '肚肚線上點餐',
  hosts: ['store.dudooeat.com'],
  gapMs: 600,
  async list(_h, linked) {
    return [...new Set(linked.flatMap(u => u.match(/store\.dudooeat\.com\/order(?:v2)?\/(?:store|menu)\/([0-9a-f]{32})/)?.[1] ?? []))];
  },
  async read(h, id, at) {
    const ask = async (path: string, body: string) => {
      const a = await h.ask(SITE + path, { method: 'POST', headers: form, body });
      return a.state === 'ok' ? parsed(a.body) : null;
    };
    const url = `${SITE}/order/store/${id}`;
    const d = await ask('/api/store/detailById', `id=${id}&lang=zh-TW`);
    if (!d) return null;
    if (!d.storeName || +d.is_order === 0) return { id, at, url, gone: true };
    const m = await ask('/order/getMenu', `storeID=${id}&meal_time_id=&platform=web&menuType=order&orderType=1&lang=zh-TW`);
    if (!m) return null;
    const types = parsed(d.config?.order_type ?? '[]') ?? [];
    const on = (t: string) => types.some((x: any) => x.text === t && !+x.disable);
    return {
      id, at, url,
      name: d.storeName,
      address: d.address,
      spot: spotOf(d.latitude, d.longitude),
      takeout: on('自取'),
      delivery: on('外送'),
      hours: dudooHours(m.store_time),
      menu: dudooMenu(m)
    };
  }
};
