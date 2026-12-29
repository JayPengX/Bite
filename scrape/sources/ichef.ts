// iCHEF's ordering sites: each restaurant's own menu, prices, address and
// hours, as the restaurant publishes them. The sitemap names every shop; two
// asks a shop. Phone numbers are never asked for (some are a person's own).
import { httpFor } from '../http.ts';

const SITE = 'https://shop.ichefpos.com';
const API = `${SITE}/api/graphql/online_restaurant`;

export interface IchefItem { name: string; price: number; type: string }
export interface IchefShop {
  id: string;
  at: string;
  gone?: true;
  name?: string;
  address?: string;
  country?: string;
  takeout?: boolean;
  delivery?: boolean;
  version?: string;
  hours?: { start: string; end: string; weekdays: string[] }[];
  menu?: { name: string; items: IchefItem[] }[];
}

const SHOP = `query biteStore($publicId: String!) { restaurant(publicId: $publicId) { accountType region { key currency }
  onlineRestaurantInformation { showPublicWebsite isTakeoutInstantOrderAvailable isDeliveryInstantOrderAvailable name address openingHoursPeriods { start end weekdays } }
  onlineOrderingMenu(platformType: ICHEF) { settingFileVersion menuHoursSnapshot { categorySnapshotUuids } } } }`;
const MENU = `query biteMenu($publicId: String, $ids: [UUID!]!) { restaurant(publicId: $publicId) { menu {
  categoriesSnapshot(uuids: $ids) { name menuItemSnapshot { name price menuItemType } } } } }`;

export const http = (gapMs = 200) => httpFor({ hosts: ['shop.ichefpos.com'], gapMs });

export const shopIds = (sitemap: string) =>
  [...new Set([...sitemap.matchAll(/\/store\/([\w-]+)\/ordering</g)].map(m => m[1]))];

export async function sitemap(h: ReturnType<typeof http>) {
  const a = await h.ask(`${SITE}/sitemap.xml`);
  return a.state === 'ok' ? shopIds(a.body) : [];
}

export async function readShop(h: ReturnType<typeof http>, id: string, today: string): Promise<IchefShop | null> {
  const ask = async (op: string, query: string, variables: object) => {
    const a = await h.ask(`${API}?op=${op}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ operationName: op, query, variables })
    });
    if (a.state !== 'ok') return null;
    try {
      return JSON.parse(a.body).data ?? {};
    } catch {
      return null;
    }
  };
  const first = await ask('biteStore', SHOP, { publicId: id });
  if (!first) return null;
  const r = first.restaurant;
  const info = r?.onlineRestaurantInformation;
  if (!r || r.accountType !== 'ACTIVE' || !info?.showPublicWebsite) return { id, at: today, gone: true };
  const shop: IchefShop = {
    id,
    at: today,
    name: info.name,
    address: info.address,
    country: r.region?.key,
    takeout: !!info.isTakeoutInstantOrderAvailable,
    delivery: !!info.isDeliveryInstantOrderAvailable,
    version: r.onlineOrderingMenu?.settingFileVersion,
    hours: info.openingHoursPeriods ?? []
  };
  const ids = [...new Set((r.onlineOrderingMenu?.menuHoursSnapshot ?? []).flatMap((m: any) => m.categorySnapshotUuids))];
  if (!ids.length || shop.country !== 'TW') return shop;
  const second = await ask('biteMenu', MENU, { publicId: id, ids });
  if (!second) return null;
  shop.menu = (second.restaurant?.menu?.categoriesSnapshot ?? []).map((c: any) => ({
    name: c.name,
    items: (c.menuItemSnapshot ?? []).map((i: any) => ({ name: i.name, price: i.price, type: i.menuItemType }))
  }));
  return shop;
}
