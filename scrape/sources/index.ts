// What Bite reads, and what it doesn't. Add an id here and it leaves the next
// build: a platform ('iding'), a chain ('kfc') or one shop ('ichef:1a2B3c4D',
// the platform and the id in its page's address).
import type { Source } from '../shop.ts';
import { dudoo } from './dudoo.ts';
import { gmaps } from './gmaps.ts';
import { ichef } from './ichef.ts';
import { iding } from './iding.ts';
import { quickclick } from './quickclick.ts';

export const OFF = new Set<string>([]);
export const SOURCES: Source[] = [ichef, dudoo, iding, quickclick, gmaps].filter(s => !OFF.has(s.id));
