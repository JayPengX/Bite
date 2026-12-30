import type { Group } from '../core/types.ts';
import { h } from './dom.ts';

/* Every kind of food as a dish on the table, seen from above: 200 × 200, drawn
   here so nothing is downloaded. Fixed strings only, never a shop's words. */
const n = (v: number) => +v.toFixed(1);
const o = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${fill}" ${more}/>`;
const egg = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0, more = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${turn} ${n(x)} ${n(y)})" ${more}/>`;
const box = (x: number, y: number, w: number, h: number, r: number, fill: string, turn = 0, more = '') => `<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${w}" height="${h}" rx="${r}" fill="${fill}" transform="rotate(${turn} ${n(x)} ${n(y)})" ${more}/>`;
const fill = (d: string, color: string, more = '') => `<path d="${d}" fill="${color}" ${more}/>`;
const line = (d: string, color: string, w: number, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const at = (deg: number, r: number): [number, number] => [100 + r * Math.cos((deg * Math.PI) / 180), 100 + r * Math.sin((deg * Math.PI) / 180)];
const each = (count: number, f: (i: number) => string) => Array.from({ length: count }, (_, i) => f(i)).join('');
/** Scattered the same way every time. */
const strew = (count: number, seed: number, within: number, f: (x: number, y: number, i: number) => string, cx = 100, cy = 100) =>
  each(count, i => { const a = (i * 137.5 + seed * 47) * (Math.PI / 180), r = within * Math.sqrt((i + 0.6) / count); return f(cx + r * Math.cos(a), cy + r * Math.sin(a), i); });

const under = o(100, 103, 97, '#000', 'opacity=".16"');
/** The lazy Susan: dishes round its edge, a hotpot in the middle. */
export const ROUND: Group[] = ['noodle', 'breakfast', 'dumpling', 'fried', 'rice', 'veg', 'japanese', 'western'];

const plate = (rim: string, well: string, edge: string) => under + o(100, 100, 96, rim) + o(100, 100, 90, 'none', `stroke="${edge}" stroke-width="2.5"`) + o(100, 100, 74, well);
const bowl = (rim: string, side: string, edge: string) => under + o(100, 100, 96, rim) + o(100, 100, 91, 'none', `stroke="${edge}" stroke-width="3"`) + o(100, 100, 84, side);
const scallion = (count: number, seed: number, within: number, cx = 100, cy = 100) => strew(count, seed, within, (x, y, i) => o(x, y, 3.4, 'none', `stroke="${i % 3 ? '#4f9d3a' : '#8cc563'}" stroke-width="2.6"`), cx, cy);
const leaf = (x: number, y: number, s: number, turn: number, color = '#4f9d3a', vein = '#8cc563') => `<g transform="translate(${n(x)} ${n(y)}) rotate(${turn}) scale(${s})">${fill('M0 -16C11 -10 12 6 0 16C-12 6 -11 -10 0 -16Z', color)}${line('M0 -11V12', vein, 1.6)}</g>`;
const shrimp = (x: number, y: number, s: number, turn: number) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${turn}) scale(${s})">${line('M-15 9C-19 -9 -4 -20 10 -12C19 -6 18 8 9 13', '#f58a5b', 12)}${line('M-12 -5L-19 -9M-3 -14L-5 -22M8 -13L12 -20M15 -3L22 -6', '#ffd2ba', 2.6)}${fill('M7 12L18 24L2 23Z', '#e4663a')}</g>`;
const sticks = (dx = 0, wood = '#7b2f22') => `<g transform="rotate(38 100 100)">${line(`M${150 + dx} -4V150`, '#000', 6, 'opacity=".14"')}${line(`M${147 + dx} -6V148`, wood, 5.5)}${line(`M${160 + dx} -6V146`, wood, 5.5)}${line(`M${147 + dx} 118V148M${160 + dx} 116V146`, '#e9c08a', 5.5)}</g>`;

export const DISHES: Record<Group, string> = {
  // 滷肉飯
  rice: bowl('#fdfdfb', '#e6ecf0', '#2f6db3') + each(16, i => { const [x, y] = at(i * 22.5, 91); return o(x, y, 2.6, '#2f6db3'); })
    + fill('M100 24C142 20 178 54 176 98C176 143 144 178 101 176C57 177 23 144 24 99C24 57 58 22 100 24Z', '#fffdf6') + strew(70, 1, 74, (x, y, i) => egg(x, y, 5, 2.1, i % 2 ? '#efe8d6' : '#f7f2e4', i * 53))
    + fill('M44 92C42 62 72 42 100 46C124 42 142 58 140 80C142 104 122 124 96 122C68 126 46 116 44 92Z', '#8a4519') + strew(26, 3, 40, (x, y, i) => box(x, y, 12, 9, 3, ['#6b3010', '#a85c26', '#c98046'][i % 3], i * 41), 92, 84)
    + egg(130, 128, 27, 22, '#fff', -28, 'stroke="#d9c9ae" stroke-width="2.5"') + o(132, 127, 11.5, '#f6a21b') + o(128, 123, 3.4, '#ffd37a')
    + each(3, i => egg(66 + i * 13, 146 + i * 3, 11, 9, '#f8d22c', 20, 'stroke="#e0b400" stroke-width="1.6"')) + leaf(60, 60, 0.7, -40) + leaf(72, 52, 0.62, 15),

  // 牛肉麵
  noodle: bowl('#fff8ec', '#ecdcc2', '#c23a22') + o(100, 100, 79, '#a8431a') + o(100, 100, 79, 'none', 'stroke="#c9642e" stroke-width="4"') + strew(14, 5, 74, (x, y) => o(x, y, 4.4, '#d9803d', 'opacity=".7"'))
    + each(6, i => line(`M${38 + i * 3} ${98 + i * 11}C${62 + i * 2} ${78 + i * 12} ${86} ${122 + i * 8} ${112} ${98 + i * 11}S${146 - i * 2} ${88 + i * 11} ${160 - i * 6} ${100 + i * 9}`, i % 2 ? '#f7dc9c' : '#fbe9bd', 7.5))
    + [[66, 62, -18], [104, 50, 8], [134, 72, 30]].map(([x, y, t]) => box(x, y, 39, 28, 9, '#7a3518', t) + box(x, y - 2, 31, 19, 7, '#964923', t) + line(`M${x - 11} ${y - 3}L${x + 11} ${y + 2}`, '#d59a72', 2.6)).join('')
    + leaf(156, 104, 1.05, 60) + leaf(150, 120, 1, 95, '#3f8a35') + scallion(13, 2, 32, 92, 104) + sticks(6),

  // 蛋餅
  breakfast: plate('#ffffff', '#eef4f8', '#7fb6dc') + `<g transform="rotate(-24 100 100)">`
    + each(5, i => box(48 + i * 26, 98, 24, 74, 10, '#dd9a26') + box(47 + i * 26, 97, 22, 71, 9, '#ffd65c') + strew(5, i, 26, (x, y) => egg(x, y, 4.2, 2.8, '#e9ab33', x * 9), 47 + i * 26, 97) + strew(4, i + 7, 25, (x, y) => box(x, y, 5, 3, 1, '#5fa23f', y * 7), 47 + i * 26, 97))
    + line('M34 92C48 72 56 118 70 94S92 74 102 98S126 114 134 92S156 78 164 98', '#7a2c12', 6.5) + '</g>'
    + o(154, 150, 21, '#fff', 'stroke="#cfdce4" stroke-width="2"') + o(154, 150, 15.5, '#c42d1a') + egg(149, 145, 5, 2.6, '#ec7a60', -35),

  // 鴛鴦鍋
  hotpot: under + box(100, 100, 206, 24, 11, '#6d757b') + o(100, 100, 93, '#c3cbd0') + o(100, 100, 86, '#8f999f') + o(100, 100, 81, '#f8ecc9')
    + fill('M100 19A81 81 0 0 1 100 181C62 172 66 124 100 100C134 76 138 28 100 19Z', '#cf2f17') + line('M100 19C138 28 134 76 100 100C66 124 62 172 100 181', '#b6c0c5', 6)
    + strew(14, 2, 30, (x, y, i) => o(x, y, i % 3 ? 4 : 6.5, i % 2 ? '#f3702d' : '#8f1505'), 146, 116) + [[142, 78], [128, 146], [156, 140]].map(([x, y]) => o(x, y, 13, '#fbe3c6') + o(x - 3, y - 4, 4, '#fff')).join('')
    + each(3, i => egg(150 + i * 5, 104 + i * 6, 12, 6.5, '#a5482c', 30 + i * 12, 'stroke="#f2c2a8" stroke-width="2.5"'))
    + leaf(56, 70, 1.35, -35, '#7dba4e', '#dcefc0') + leaf(74, 54, 1.15, 25, '#5da23c', '#cde8ad') + o(52, 112, 14, '#ffc933') + strew(9, 1, 10, (x, y) => o(x, y, 2.3, '#e79c0c'), 52, 112)
    + o(80, 92, 12, '#8b5a34') + line('M73 92H87M80 85V99', '#f0d9b8', 3.2) + each(6, i => line(`M${58 + i * 4} ${156 - i}L${54 + i * 5} ${136}`, '#fffaf0', 3) + o(54 + i * 5, 135, 3.4, '#fff')),

  // 燒肉
  grill: under + o(100, 100, 96, '#454b50') + o(100, 100, 88, '#23272a') + o(100, 100, 80, '#3a1a12') + strew(24, 4, 72, (x, y, i) => o(x, y, 9 + (i % 3) * 2, ['#ff6a1c', '#7a1f0c', '#d63f10', '#2c1510'][i % 4]))
    + each(9, i => { const x = 28 + i * 18, h = Math.sqrt(80 * 80 - (x - 100) ** 2); return line(`M${x} ${n(100 - h)}V${n(100 + h)}`, '#aeb7bc', 4); })
    + [[70, 66, -16], [124, 60, 14], [82, 118, 10]].map(([x, y, t]) => egg(x, y, 30, 18, '#b04a2c', t) + egg(x, y - 1, 26, 14, '#d06a45', t) + `<g transform="rotate(${t} ${x} ${y})">${line(`M${x - 15} ${y - 7}L${x - 9} ${y + 8}M${x - 2} ${y - 10}L${x + 4} ${y + 10}M${x + 11} ${y - 8}L${x + 16} ${y + 6}`, '#fbe0cf', 3)}</g>`).join('')
    + [[140, 106], [146, 132]].map(([x, y]) => o(x, y, 12.5, '#f3e2b8') + o(x, y, 7.5, 'none', 'stroke="#d9bb7c" stroke-width="2.4"')).join('') + egg(108, 150, 21, 11, '#4f9d3a', 8) + line('M92 148L124 152', '#a6d880', 2.4),

  // 小籠包
  dumpling: under + o(100, 100, 96, '#b67a37') + o(100, 100, 90, '#dba45c') + each(3, i => o(100, 100, 94 - i * 5, 'none', 'stroke="#c48a45" stroke-width="1.6"')) + o(100, 100, 77, '#f2e0b8')
    + each(8, i => line(`M${30 + i * 20} ${n(100 - Math.sqrt(Math.max(0, 74 * 74 - (70 - i * 20) ** 2)))}V${n(100 + Math.sqrt(Math.max(0, 74 * 74 - (70 - i * 20) ** 2)))}`, '#e2c990', 3))
    + [[100, 100], ...each6(48)].map(([x, y]) => o(x, y + 2, 24, '#c9a978', 'opacity=".6"') + o(x, y, 23, '#fffaf0') + each(11, k => { const a = (k * 360) / 11 * (Math.PI / 180); return line(`M${n(x + 5 * Math.cos(a))} ${n(y + 5 * Math.sin(a))}Q${n(x + 13 * Math.cos(a + 0.12))} ${n(y + 13 * Math.sin(a + 0.12))} ${n(x + 18 * Math.cos(a + 0.42))} ${n(y + 18 * Math.sin(a + 0.42))}`, '#dcc9a6', 1.9); }) + o(x, y, 4, '#d8c29a')).join(''),

  // 壽司
  japanese: plate('#26313f', '#33404f', '#5d7086')
    + [[66, 66], [104, 58]].map(([x, y]) => o(x, y, 20, '#16211b') + o(x, y, 16.5, '#fffdf7') + strew(9, x, 13, (a, b) => o(a, b, 1.6, '#e8e2d2'), x, y) + o(x, y, 7.5, x < 80 ? '#ff7d4a' : '#ffd23e') + box(x + 3, y + 3, 6, 6, 1.5, '#6db04a')).join('')
    + [[74, 116, '#ff8552', '#ffc3a2'], [112, 124, '#e2493b', '#f79a86'], [146, 98, '#ff8552', '#ffc3a2']].map(([x, y, a, b]) => `<g transform="rotate(24 ${x} ${y})">${box(+x, +y + 2, 29, 54, 12, '#fffdf7')}${box(+x, +y - 1, 25, 56, 11, String(a))}${line(`M${+x - 8} ${+y - 16}L${+x + 8} ${+y - 9}M${+x - 9} ${+y - 3}L${+x + 9} ${+y + 4}M${+x - 8} ${+y + 11}L${+x + 7} ${+y + 17}`, String(b), 3)}</g>`).join('')
    + o(142, 60, 9, '#9cc75c') + o(139, 57, 3.4, '#c7e394') + each(3, i => egg(120 + i * 8, 158 - i * 3, 8, 6, '#ffb9b0', 20)),

  // 石鍋拌飯
  korean: under + o(100, 100, 96, '#2b2827') + o(100, 100, 89, '#4a4442') + o(100, 100, 80, '#fff8e8')
    + ['#5d9e3c', '#f0862a', '#f3e6bf', '#7a4a2c', '#ffcf3f', '#a33a25'].map((color, i) => { const [x, y] = at(i * 60, 78), [u, v] = at(i * 60 + 60, 78); return fill(`M100 100L${n(x)} ${n(y)}A78 78 0 0 1 ${n(u)} ${n(v)}Z`, color) + each(7, k => { const [a, b] = at(i * 60 + 8 + k * 7.4, 36 + (k % 3) * 5), [c, d] = at(i * 60 + 6 + k * 8, 72 - (k % 2) * 6); return line(`M${n(a)} ${n(b)}L${n(c)} ${n(d)}`, ['#8dc863', '#ffb066', '#fffaf0', '#a87350', '#ffe58c', '#d4644a'][i], 3.6); }); }).join('')
    + fill('M100 62C120 60 136 78 134 100C138 122 120 138 100 135C78 139 63 122 66 100C62 80 80 60 100 62Z', '#fff') + o(101, 99, 17, '#ffa81f') + o(95, 93, 5, '#ffdb8a') + strew(12, 4, 30, (x, y) => egg(x, y, 2.6, 1.6, '#e9cf96', x * 5)),

  // 綠咖哩
  southeast: bowl('#f7f3e8', '#d9e3d0', '#1f8f86') + o(100, 100, 79, '#b9c25a') + line('M46 86C66 56 110 52 128 74S154 126 122 142S62 140 60 112', '#e9ecb0', 8, 'opacity=".85"') + strew(12, 6, 70, (x, y) => o(x, y, 3.4, '#e0e59a'))
    + shrimp(68, 72, 1.15, -14) + shrimp(138, 88, 1.15, 80) + shrimp(80, 138, 1.15, 200)
    + leaf(104, 98, 1.15, 38, '#2f7d3a') + leaf(118, 108, 1, 84, '#3f9447')
    + line('M100 48C108 42 116 43 123 49', '#d9291c', 6.5) + line('M44 104C47 111 52 115 58 116', '#d9291c', 6)
    + o(142, 146, 21, '#5fae3c') + o(142, 146, 17, '#f0f7cf') + each(8, i => { const a = (i * 45 * Math.PI) / 180, b = ((i * 45 + 34) * Math.PI) / 180; return fill(`M${n(142 + 3 * Math.cos((a + b) / 2))} ${n(146 + 3 * Math.sin((a + b) / 2))}L${n(142 + 14.5 * Math.cos(a))} ${n(146 + 14.5 * Math.sin(a))}A14.5 14.5 0 0 1 ${n(142 + 14.5 * Math.cos(b))} ${n(146 + 14.5 * Math.sin(b))}Z`, '#b5dc72'); }),

  // 披薩
  western: under + o(100, 100, 96, '#8f5a2c') + o(100, 100, 91, '#a86c38') + o(100, 100, 83, '#d98d35') + strew(14, 3, 80, (x, y) => o(x, y, 4, '#b86a1e')) + o(100, 100, 72, '#c9361d') + o(100, 100, 69, '#ffc94d') + strew(18, 2, 62, (x, y, i) => o(x, y, 6 + (i % 3) * 2, i % 2 ? '#ffdf8a' : '#f7b232'))
    + [[70, 68], [122, 62], [136, 112], [92, 104], [62, 122], [108, 146]].map(([x, y]) => o(x, y, 14, '#a82413') + o(x, y, 11.5, '#d2402a') + o(x - 3, y - 3, 2.4, '#ef8a72') + o(x + 4, y + 2, 1.8, '#ef8a72')).join('')
    + leaf(98, 74, 0.85, 30) + leaf(118, 122, 0.8, -60) + leaf(74, 96, 0.75, 100) + each(4, i => { const [x, y] = at(i * 45 + 22, 84), [u, v] = at(i * 45 + 202, 84); return line(`M${n(x)} ${n(y)}L${n(u)} ${n(v)}`, '#a35217', 2.6, 'opacity=".75"'); }),

  // 雞排
  fried: plate('#fff6e6', '#fbe7c4', '#e2572b') + fill('M34 58L146 32L172 132L62 166Z', '#fff') + line('M46 74L148 50M52 96L156 72M58 118L160 96M64 140L166 118', '#f2c5b2', 2.6)
    + fill('M52 88C48 62 78 44 102 50C128 42 156 64 150 90C158 116 136 144 108 140C80 150 50 126 52 88Z', '#b8641a') + fill('M56 86C54 64 80 49 102 54C126 47 151 66 146 89C152 112 133 138 107 134C82 143 55 122 56 86Z', '#e39a35')
    + strew(44, 7, 41, (x, y, i) => o(x, y, 3 + (i % 4) * 1.3, ['#f5bd5c', '#c97722', '#ffd887', '#d98a2b'][i % 4]), 101, 94) + strew(12, 3, 30, (x, y) => o(x, y, 1.6, '#8a2413'), 101, 94)
    + leaf(140, 142, 0.8, 50, '#3b7f33') + leaf(126, 150, 0.7, 100, '#4f9d3a') + fill('M42 122A24 24 0 0 0 78 154Z', '#ffd62e') + fill('M46.5 126A18 18 0 0 0 73.5 150Z', '#fff3a8') + line('M60 138L52 142M60 138L60 149', '#ffd62e', 2.4),

  // 蔬食
  veg: plate('#fdfefb', '#eaf3df', '#74ad4b') + each(11, i => { const [x, y] = at(i * 33, 50); return leaf(x, y, 1.75, i * 33 + 90, ['#5da23c', '#86bf55', '#3f8a35'][i % 3], '#c9e8a6'); }) + each(6, i => { const [x, y] = at(i * 60 + 20, 24); return leaf(x, y, 1.5, i * 60 + 100, ['#a5d472', '#7dba4e'][i % 2], '#e2f4c8'); })
    + [[70, 70], [130, 82], [84, 134]].map(([x, y]) => o(x, y, 14, '#c62a1a') + o(x, y, 11, '#f0604a') + each(3, k => egg(x + 5 * Math.cos(k * 2.1), y + 5 * Math.sin(k * 2.1), 3.2, 2.2, '#ffd0a8', k * 120))).join('')
    + [[106, 62], [122, 122], [62, 104]].map(([x, y], i) => box(x, y, 21, 21, 4, '#fff8e4', 18 + i * 24, 'stroke="#e4d2a4" stroke-width="2"')).join('') + strew(12, 5, 30, (x, y) => o(x, y, 3.6, '#ffc933')) + o(100, 98, 11, '#8a3f7c') + o(100, 98, 7.5, 'none', 'stroke="#e2b2da" stroke-width="2.4"') + o(100, 98, 3, '#e2b2da'),

  // 蒸魚
  taiwan: plate('#fffefa', '#f3ead8', '#d2412a') + egg(100, 102, 74, 46, '#b5672a', -20) + `<g transform="rotate(-20 100 100)">`
    + fill('M150 100L186 74C180 92 180 108 186 126Z', '#d9603f') + fill('M22 100C36 66 82 58 118 72C138 80 150 92 160 100C150 108 138 120 118 128C82 142 36 134 22 100Z', '#e8755a') + fill('M52 118C76 128 104 124 134 112C120 126 98 134 76 132C66 130 58 126 52 118Z', '#ffd9c8')
    + line('M58 72C68 88 68 112 58 128', '#b9432c', 3) + each(3, i => line(`M${82 + i * 19} ${80 + i}L${92 + i * 18} ${118 - i * 2}`, '#fff1e8', 6)) + o(40, 94, 6.5, '#fff') + o(39, 94, 3.6, '#1b1b1b') + fill('M84 66C96 52 116 56 126 74C112 68 98 66 84 66Z', '#d9603f') + '</g>'
    + each(9, i => line(`M${70 + i * 8} ${92 - i * 3}L${84 + i * 7} ${72 + (i % 3) * 14}`, i % 2 ? '#6db04a' : '#c6e6a0', 3.6)) + each(4, i => line(`M${84 + i * 13} ${104 - i * 5}L${96 + i * 11} ${92 - i * 4}`, '#d9291c', 3.4)) + leaf(52, 146, 0.9, 40) + leaf(66, 154, 0.8, 80, '#3f8a35'),

  // 臭豆腐
  snack: plate('#fff3dc', '#f7dfb4', '#d4622a')
    + [[72, 66, 12], [112, 60, -10], [142, 88, 20], [92, 100, -16], [128, 126, 8]].map(([x, y, t]) => box(x, y + 3, 36, 36, 7, '#9c5512', t) + box(x, y, 35, 35, 7, '#dd9430', t) + box(x, y - 1, 25, 25, 6, '#f3ba5c', t) + strew(5, x, 10, (a, b) => o(a, b, 1.9, '#c87d22'), x, y)).join('')
    + fill('M38 112C44 98 66 104 76 118C92 124 90 146 74 154C54 160 34 138 38 112Z', '#f4f8e4') + each(9, i => line(`M${44 + i * 4} ${112 + (i % 3) * 9}Q${58 + i * 2} ${118 + (i % 2) * 14} ${64 + i * 2} ${134 + (i % 4) * 5}`, ['#fff', '#cfe3a2', '#f59a43'][i % 3], 4))
    + line('M62 58C82 74 104 48 122 68S144 96 124 104S98 96 88 108', '#a52413', 5.5, 'opacity=".92"') + leaf(110, 88, 0.62, 30) + leaf(120, 92, 0.55, 80),

  // 還沒有菜
  other: plate('#ffffff', '#eef1ef', '#9fb0a6') + o(100, 100, 74, 'none', 'stroke="#d9e0dc" stroke-width="2"') + egg(78, 72, 20, 8, '#fff', -42) + sticks(-46)
};
function each6(r: number): [number, number][] { return Array.from({ length: 6 }, (_, i) => at(i * 60 + 30, r)); }

export function dish(g: Group): SVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 200 200');
  s.setAttribute('class', 'dish');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = DISHES[g];
  return s;
}

/** The round table; it turns while Bite looks. */
export const table = () => h('div.cloth', { 'aria-hidden': 'true' }, h('div.susan', null, ROUND.map((g, i) => h('i', { style: `--i:${i}` }, dish(g))), dish('hotpot')));
