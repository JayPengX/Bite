/** A card a thumb can push aside: right for the one before, left for the next. The very edge is the browser's own. */
export function swipe(el: HTMLElement, back: (() => void) | null, on: () => void) {
  let x = 0, y = 0, dx = 0, mine: boolean | null = null, began = 0;
  const put = (to: number, slow = false) => { el.style.transition = slow ? 'translate 0.18s ease-out' : 'none'; el.style.translate = to ? `${to}px 0` : ''; };
  el.addEventListener('touchstart', e => {
    const t = e.touches[0];
    mine = e.touches.length > 1 || el.classList.contains('taken') || t.clientX < 24 || t.clientX > innerWidth - 24 ? false : null;
    [x, y, dx, began] = [t.clientX, t.clientY, 0, e.timeStamp];
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (mine === false) return;
    const t = e.touches[0], ax = t.clientX - x, ay = t.clientY - y;
    if (mine === null) {
      if (Math.hypot(ax, ay) < 8) return;
      mine = Math.abs(ax) > Math.abs(ay) * 1.4;
      if (!mine) return;
    }
    if (e.cancelable) e.preventDefault();
    // Nothing before it: it gives a little, and springs back.
    dx = ax > 0 && !back ? ax / 5 : ax;
    put(dx);
  }, { passive: false });
  const end = (e: TouchEvent) => {
    if (!mine) return;
    mine = false;
    const go = e.type === 'touchend' && (Math.abs(dx) > el.offsetWidth * 0.28 || (Math.abs(dx) > 40 && Math.abs(dx) / (e.timeStamp - began) > 0.5)) ? (dx > 0 ? back : on) : null;
    put(go ? Math.sign(dx) * innerWidth : 0, true);
    if (go) setTimeout(go, 140);
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}
