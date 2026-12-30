// Product icons: one drawing style for all 18 products, inline SVG, drawn for this project (no icon pack, no emoji).
// Style: simple rounded shapes, a deep navy outline of one weight (2.2), flat fills from the interface palette
// (amber, teal, light teal, warm cream). The circle plate with its soft inner light is CSS (`.pic`).
// The shape tells the product apart, not the colour. Red is never used (it means money lost).
const N = '#12203A'; // deep navy outline
const AMB = '#F4A93B', TEAL = '#2E7D69', LT = '#8FD6C0', CREAM = '#FFF1D6';
const O = `stroke="${N}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
const f = (fill: string) => `fill="${fill}" ${O}`;
const line = (w = 2.2) => `fill="none" stroke="${N}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const carton = (band: string) => `<path d="M14 15 19 6h10l5 9v25a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" ${f(CREAM)}/><path d="M14 15h20v8H14z" ${f(band)}/><path d="M19 6l-2 9M29 6l2 9" ${line(1.6)}/>`;

const SHAPES: Record<string, string> = {
  bread: `<path d="M7 28c0-9 7-15 17-15s17 6 17 15v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" ${f(AMB)}/><path d="M16 21l4 8M24 19l4 9M32 22l3 6" ${line(2.6).replace(N, CREAM)}/>`,
  milk: `${carton(LT)}<path d="M24 27c-3 4-4.500 6-4.500 8a4.500 4.500 0 0 0 9 0c0-2-1.500-4-4.500-8z" ${f(TEAL)}/>`,
  lactosefree: `${carton(TEAL)}<path d="M19 38c0-7 4-11 11-11 0 7-4 11-11 11z" ${f(LT)}/><path d="M19 38l7-7" ${line(1.8)}/>`,
  oj: `<path d="M11 14h26l-3 25a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" ${f(AMB)}/><path d="M12.500 22h23" ${line(1.8)}/><circle cx="36" cy="12" r="8" ${f(AMB)}/><circle cx="36" cy="12" r="4" ${f(CREAM)}/><path d="M36 8v8M32 12h8" ${line(1.6)}/>`,
  eggs: `<ellipse cx="13" cy="22" rx="6" ry="8" ${f(CREAM)}/><ellipse cx="24" cy="20" rx="6" ry="8" ${f(CREAM)}/><ellipse cx="35" cy="22" rx="6" ry="8" ${f(CREAM)}/><path d="M5 28h38l-3.500 12H8.500z" ${f(TEAL)}/>`,
  bananas: `<path d="M11 10c1 19 12 30 30 27-2 4-6 7-12 7C14 44 5 31 6 14c0-3 3-6 5-4z" ${f(AMB)}/><path d="M11 10 9 5" ${line(3.600)}/><path d="M16 17c2 11 9 17 19 19" ${line(1.6)}/>`,
  water: `<rect x="19" y="3" width="10" height="7" rx="2" ${f(TEAL)}/><path d="M17 10h14l4 8v22a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V18z" ${f(CREAM)}/><path d="M13 28c4-3.500 7 3.500 11 0s7 3.500 11 0v12a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3z" ${f(LT)}/>`,
  pasta: `<path d="M5 12 21 22 5 32z" ${f(AMB)}/><path d="M43 12 27 22l16 10z" ${f(AMB)}/><rect x="19" y="15" width="10" height="14" rx="4" ${f(AMB)}/><path d="M9 18l6 4M9 26l6-4M39 18l-6 4M39 26l-6-4" ${line(1.5)}/><path d="M10 38c6 4 22 4 28 0" ${line(2.200)}/>`,
  coffee: `<path d="M7 20h26v10a10 10 0 0 1-10 10h-6A10 10 0 0 1 7 30z" ${f(CREAM)}/><path d="M33 23h3a5 5 0 0 1 0 10h-4" ${line()}/><ellipse cx="20" cy="20" rx="13" ry="3.500" ${f(AMB)}/><path d="M15 14c-2.500-3 2.500-4 0-8M24 14c-2.500-3 2.500-4 0-8" ${line(2)}/><path d="M9 43h24" ${line()}/>`,
  toilet: `<rect x="8" y="14" width="32" height="26" rx="6" ${f(CREAM)}/><ellipse cx="24" cy="14" rx="16" ry="6" ${f(CREAM)}/><ellipse cx="24" cy="14" rx="5" ry="2.200" fill="${N}"/><path d="M14 27h20M14 33h20" ${line(1.800).replace(N, LT)}/>`,
  apples: `<path d="M24 16c-5-4-15-2-15 11 0 9 6 17 11 17 2 0 3-1 4-1s2 1 4 1c5 0 11-8 11-17 0-13-10-15-15-11z" ${f(LT)}/><path d="M24 16c0-4 2-7 5-9" ${line(2.600)}/><path d="M27 10c3-3 8-2 9 1-3 2-7 2-9-1z" ${f(TEAL)}/>`,
  tomatoes: `<circle cx="24" cy="27" r="16" ${f(AMB)}/><path d="M24 11l-3.500 5L15 14.500l3.500 4.500L15 24l5.500-1 3.500 4.500 3.500-4.500 5.500 1-3.500-5 3.500-4.500-5.500 1.500z" ${f(TEAL)}/>`,
  rice: `<path d="M6 25h36c0 10-8 17-18 17S6 35 6 25z" ${f(TEAL)}/><path d="M9 25a15 13 0 0 1 30 0z" ${f(CREAM)}/><path d="M17 20h.01M24 16h.01M31 20h.01M21 23h.01M28 23h.01" ${line(2.800)}/>`,
  catfood: `<path d="M10 14h28v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" ${f(TEAL)}/><ellipse cx="24" cy="14" rx="14" ry="4.500" ${f(CREAM)}/><ellipse cx="24" cy="33" rx="6" ry="4.600" ${f(CREAM)}/><circle cx="16.500" cy="26.500" r="2.200" ${f(CREAM)}/><circle cx="22" cy="23.500" r="2.200" ${f(CREAM)}/><circle cx="28" cy="23.500" r="2.200" ${f(CREAM)}/><circle cx="33.500" cy="26.500" r="2.200" ${f(CREAM)}/>`,
  cheese: `<path d="M4 33 42 15v18a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" ${f(AMB)}/><path d="M4 33 42 15 30 10 4 22z" ${f(CREAM)}/><circle cx="14" cy="31" r="2.800" ${f(CREAM)}/><circle cx="26" cy="27" r="2.200" ${f(CREAM)}/><circle cx="34" cy="30" r="3" ${f(CREAM)}/>`,
  chicken: `<path d="M24 24 11 37" stroke="${N}" stroke-width="8.500" stroke-linecap="round"/><path d="M24 24 11 37" stroke="${CREAM}" stroke-width="4.200" stroke-linecap="round"/><circle cx="9" cy="35" r="3.500" ${f(CREAM)}/><circle cx="13" cy="39" r="3.500" ${f(CREAM)}/><path d="M31 5c8 0 13 6 11 13s-9 10-15 6c-3-2-5-4-6-7-1-6 4-12 10-12z" ${f(AMB)}/><path d="M32 12c3 0 5 2 5 5" ${line(1.800)}/>`,
  snacks: `<path d="M10 8l3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3v4l-2 3 2 3-2 3 2 3-2 3 2 3-2 4 2 3-3 3-3-3-3 3-3-3-3 3-3-3-3 3-3-3-3 3-3-3z" ${f(AMB)}/><circle cx="24" cy="26" r="8" ${f(TEAL)}/><path d="m24 21 1.800 3.600 4 .6-2.900 2.800.7 4L24 30l-3.600 2 .7-4-2.900-2.800 4-.6z" ${f(CREAM)}/>`,
  dishsoap: `<path d="M18 4h12l2 4h6v5H20v-5h-2z" ${f(TEAL)}/><path d="M16 14h16a3 3 0 0 1 3 3v23a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z" ${f(LT)}/><path d="M13 27h22" ${line(1.800)}/><circle cx="40" cy="22" r="3.600" ${f(CREAM)}/><circle cx="42" cy="31" r="2.400" ${f(CREAM)}/>`,
};

export function productIcon(pid: string, cls = ''): string {
  return `<svg class="pic ${cls}" viewBox="0 0 48 48" aria-hidden="true">${SHAPES[pid] ?? SHAPES.bread}</svg>`;
}
export const PRODUCT_ICON_IDS = Object.keys(SHAPES);
