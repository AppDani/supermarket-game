// Small flat product icons drawn as inline SVG (no emoji, no external assets).
import { PRODUCT_BY_ID } from '../sim/data';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
function shade(n: number, f: number): string {
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

type Shape = (c: string, d: string, l: string) => string;
const bottle: Shape = (c, d, l) => `<rect x="19" y="5" width="10" height="8" rx="2" fill="${d}"/><path d="M17 14h14l3 6v22a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V20z" fill="${c}" stroke="${d}" stroke-width="2"/><rect x="16" y="26" width="16" height="9" rx="2" fill="${l}"/>`;
const carton: Shape = (c, d, l) => `<path d="M14 6h20l4 8v28a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V14z" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M10 14h28" stroke="${d}" stroke-width="2"/><rect x="15" y="24" width="18" height="10" rx="2" fill="${l}"/>`;
const loaf: Shape = (c, d, l) => `<path d="M8 28c0-9 7-15 16-15s16 6 16 15v10a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M17 20l3 6M25 18l3 7M32 22l2 5" stroke="${l}" stroke-width="2.5" stroke-linecap="round"/>`;
const eggs: Shape = (c, d, l) => `<rect x="6" y="26" width="36" height="15" rx="4" fill="${d}"/><ellipse cx="15" cy="23" rx="6" ry="8" fill="${c}" stroke="${d}" stroke-width="1.5"/><ellipse cx="24" cy="22" rx="6" ry="8" fill="${c}" stroke="${d}" stroke-width="1.5"/><ellipse cx="33" cy="23" rx="6" ry="8" fill="${c}" stroke="${d}" stroke-width="1.5"/><ellipse cx="13" cy="20" rx="2" ry="3" fill="${l}"/>`;
const banana: Shape = (c, d) => `<path d="M10 14c3 16 14 26 30 24-1 3-4 6-9 6C18 44 7 32 7 18c0-3 1-5 3-4z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/><path d="M10 14l-2-5" stroke="${d}" stroke-width="3" stroke-linecap="round"/>`;
const apple: Shape = (c, d, l) => `<path d="M24 14c-5-4-15-2-15 11 0 9 6 18 11 18 2 0 3-1 4-1s2 1 4 1c5 0 11-9 11-18 0-13-10-15-15-11z" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M24 14c0-4 2-7 5-8" stroke="#5b3a1d" stroke-width="2.5" stroke-linecap="round" fill="none"/><path d="M27 9c3-3 7-2 8 0-3 2-6 2-8 0z" fill="#4f9d4a"/><ellipse cx="17" cy="23" rx="2.5" ry="4" fill="${l}"/>`;
const bag: Shape = (c, d, l) => `<path d="M12 8h24l2 6v26a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V14z" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M10 14h28" stroke="${d}" stroke-width="2" stroke-dasharray="3 2"/><circle cx="24" cy="28" r="7" fill="${l}"/>`;
const roll: Shape = (c, d, l) => `<rect x="8" y="14" width="32" height="26" rx="6" fill="${c}" stroke="${d}" stroke-width="2"/><ellipse cx="24" cy="14" rx="16" ry="6" fill="${l}" stroke="${d}" stroke-width="2"/><ellipse cx="24" cy="14" rx="5" ry="2.2" fill="${d}"/>`;
const can: Shape = (c, d, l) => `<path d="M12 12h24v28a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" fill="${c}" stroke="${d}" stroke-width="2"/><ellipse cx="24" cy="12" rx="12" ry="4" fill="${l}" stroke="${d}" stroke-width="2"/><rect x="12" y="22" width="24" height="12" fill="${l}"/><circle cx="24" cy="28" r="3.2" fill="${d}"/>`;

const cheese: Shape = (c, d, l) => `<path d="M5 33 40 15v18a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/><path d="M5 33 40 15 28 12 5 24z" fill="${l}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="31" r="2.6" fill="${d}"/><circle cx="29" cy="28" r="2" fill="${d}"/><circle cx="23" cy="20" r="1.6" fill="${d}"/>`;
const drumstick: Shape = (c, d, l) => `<path d="M30 6c8 0 13 6 11 13s-9 9-14 6c-3-2-5-4-6-6-1-5 3-13 9-13z" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M23 22 11 34" stroke="${l}" stroke-width="5" stroke-linecap="round"/><circle cx="9" cy="36" r="4" fill="${l}" stroke="${d}" stroke-width="1.5"/><circle cx="13" cy="40" r="3.4" fill="${l}" stroke="${d}" stroke-width="1.5"/><path d="M31 11c3 0 5 1.5 6 4" stroke="${l}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`;
const soap: Shape = (c, d, l) => `<rect x="21" y="3" width="12" height="4" rx="2" fill="${d}"/><path d="M27 6v5" stroke="${d}" stroke-width="3"/><path d="M15 12h18l2 7v21a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V19z" fill="${c}" stroke="${d}" stroke-width="2"/><circle cx="24" cy="30" r="6" fill="${l}"/>`;

const SHAPES: Record<string, Shape> = {
  bread: loaf, milk: carton, eggs, bananas: banana, water: bottle, pasta: bag, coffee: bag, toilet: roll,
  apples: apple, rice: bag, lactosefree: carton, catfood: can,
  tomatoes: apple, cheese, oj: carton, chicken: drumstick, snacks: bag, dishsoap: soap,
};

export function productIcon(pid: string, cls = ''): string {
  const p = PRODUCT_BY_ID[pid];
  const shape = SHAPES[pid] ?? bag;
  const c = hex(p.color), d = shade(p.color, 0.55), l = shade(p.color, 1.22);
  return `<svg class="pic ${cls}" viewBox="0 0 48 48" aria-hidden="true">${shape(c, d, l)}</svg>`;
}
