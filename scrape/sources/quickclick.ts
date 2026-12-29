// QuickClick 快一點: restaurants' own ordering pages.
import { parsed, type Source } from '../shop.ts';

const SITE = 'https://order.quickclick.cc';

export const quickMenu = (cats: any[], products: any[]) => {
  const name = new Map(cats.map(c => [c.categoryId, c.categoryName ?? '']));
  const out = new Map<string, any[]>();
  for (const p of products) {
    if (!p.isVisibled) continue;
    const k = name.get(p.productCategoryId) ?? '';
    out.set(k, [...(out.get(k) ?? []), { name: p.productName, price: Number(p.productAmount) }]);
  }
  return [...out].map(([n, items]) => ({ name: n, items }));
};

export const quickclick: Source = {
  id: 'quickclick',
  name: 'QuickClick 快一點',
  hosts: ['order.quickclick.cc'],
  gapMs: 600,
  async list(_h, linked) {
    return [...new Set(linked.flatMap(u => u.match(/order\.quickclick\.cc\/tw\/food\/(P_\w+)/)?.[1] ?? []))];
  },
  async read(h, id, at) {
    const url = `${SITE}/tw/food/${id}`;
    const ask = async (path: string) => {
      const a = await h.ask(`${SITE}/apis${path}`);
      return a.state === 'missing' ? 'gone' : a.state === 'ok' ? parsed(a.body) : null;
    };
    const s = await ask(`/shops/${id}`);
    if (s === 'gone') return { id, at, url, gone: true };
    if (!s) return null;
    const menu = await ask(`/shops/${id}/menu?mt=toGo`);
    if (menu === 'gone' || !menu?.menuId) return { id, at, url, gone: true };
    const cats = await ask(`/shops/${id}/menu/${menu.menuId}/category`);
    const products = await ask(`/shops/${id}/menu/${menu.menuId}/products?mt=toGo`);
    if (!Array.isArray(cats) || !Array.isArray(products)) return null;
    return { id, at, url, name: s.name, address: s.address, takeout: !!s.isToGo, dineIn: !!s.isEatIn, delivery: !!s.isDelivery, menu: quickMenu(cats, products) };
  }
};
