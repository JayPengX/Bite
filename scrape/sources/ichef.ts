// iCHEF's ordering sites: each restaurant's own menu, prices, address and
// hours, as the restaurant publishes them. The sitemap names every shop; two
// asks a shop. Phone numbers are never asked for (some are a person's own).
import { parsed, shutDown, type Hours, type Source } from '../shop.ts';

const SITE = 'https://shop.ichefpos.com';
const API = `${SITE}/api/graphql/online_restaurant`;

const SHOP = `query biteStore($publicId: String!) { restaurant(publicId: $publicId) { accountType region { key currency }
  onlineRestaurantInformation { showPublicWebsite isTakeoutInstantOrderAvailable isDeliveryInstantOrderAvailable name address restaurantAnnouncement openingHoursPeriods { start end weekdays } }
  onlineOrderingMenu(platformType: ICHEF) { settingFileVersion menuHoursSnapshot { startTime endTime weekdays categorySnapshotUuids } } } }`;
const MENU = `query biteMenu($publicId: String, $ids: [UUID!]!) { restaurant(publicId: $publicId) { menu {
  categoriesSnapshot(uuids: $ids) { uuid name menuItemSnapshot { name price menuItemType } } } } }`;

export const shopIds = (sitemap: string) =>
  [...new Set([...sitemap.matchAll(/\/store\/([\w-]+)\/ordering</g)].map(m => m[1]))];

const DAY = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const ichefHours = (rows: any[]): Hours[] =>
  (rows ?? []).map(r => ({
    days: (r.weekdays ?? []).map((d: any) => (typeof d === 'number' ? d : DAY.indexOf(String(d).toUpperCase()) + 1)).filter((d: number) => d > 0),
    start: String(r.start).slice(0, 5),
    end: String(r.end).slice(0, 5)
  }));

// A category's serving times: 午間套餐 11:00-14:00, 消夜 from 21:00.
export const servedAt = (menus: any[]): Map<string, Hours[]> => {
  const out = new Map<string, Hours[]>();
  for (const m of menus ?? [])
    for (const h of ichefHours([{ weekdays: m.weekdays, start: m.startTime, end: m.endTime }]))
      if (h.days.length && /^\d\d:\d\d$/.test(h.start) && /^\d\d:\d\d$/.test(h.end))
        for (const c of m.categorySnapshotUuids ?? []) out.set(c, [...(out.get(c) ?? []), h]);
  return out;
};

export const ichef: Source = {
  id: 'ichef',
  name: 'iCHEF 線上點餐',
  hosts: ['shop.ichefpos.com'],
  gapMs: 200,
  async list(h) {
    const a = await h.ask(`${SITE}/sitemap.xml`);
    return a.state === 'ok' ? shopIds(a.body) : [];
  },
  async read(h, id, at) {
    const url = `${SITE}/store/${id}/ordering`;
    const ask = async (op: string, query: string, variables: object) => {
      const a = await h.ask(`${API}?op=${op}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ operationName: op, query, variables })
      });
      const j = a.state === 'ok' ? parsed(a.body) : null;
      return j && (j.data ?? {});
    };
    const first = await ask('biteStore', SHOP, { publicId: id });
    if (!first) return null;
    const r = first.restaurant;
    const info = r?.onlineRestaurantInformation;
    // Singapore, Malaysia and Hong Kong shops share the sitemap.
    if (!r || r.accountType !== 'ACTIVE' || !info?.showPublicWebsite || r.region?.key !== 'TW' || shutDown(info.restaurantAnnouncement)) return { id, at, url, gone: true };
    const shop = {
      id, at, url,
      name: info.name,
      address: info.address,
      takeout: !!info.isTakeoutInstantOrderAvailable,
      delivery: !!info.isDeliveryInstantOrderAvailable,
      hours: ichefHours(info.openingHoursPeriods)
    };
    const served = servedAt(r.onlineOrderingMenu?.menuHoursSnapshot);
    const ids = [...new Set((r.onlineOrderingMenu?.menuHoursSnapshot ?? []).flatMap((m: any) => m.categorySnapshotUuids))];
    if (!ids.length) return shop;
    const second = await ask('biteMenu', MENU, { publicId: id, ids });
    if (!second) return null;
    return {
      ...shop,
      menu: (second.restaurant?.menu?.categoriesSnapshot ?? []).map((c: any) => ({
        name: c.name,
        ...(served.has(c.uuid) ? { h: served.get(c.uuid) } : {}),
        items: (c.menuItemSnapshot ?? []).map((i: any) => ({ name: i.name, price: i.price, ...(i.menuItemType === 'item' ? {} : { type: i.menuItemType }) }))
      }))
    };
  }
};
