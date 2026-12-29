// The ordering platforms Bite reads. To stop using one, set `off` here: its
// menus leave the next build.
import type { Source } from '../shop.ts';
import { dudoo } from './dudoo.ts';
import { ichef } from './ichef.ts';
import { iding } from './iding.ts';
import { quickclick } from './quickclick.ts';

const off = new Set<string>([]);
export const SOURCES: Source[] = [ichef, dudoo, iding, quickclick].filter(s => !off.has(s.id));
