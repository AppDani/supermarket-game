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
  milk: `<path d="M14 15 19 6h10l5 9v25a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" ${f(CREAM)}/><path d="M14 15h20v8H14z" ${f(LT)}/><path d="M24 27c-3 4-4.500 6-4.500 8a4.500 4.500 0 0 0 9 0c0-2-1.500-4-4.500-8z" ${f(AMB)}/>`,
  lactosefree: `<path d="M14 15 19 6h10l5 9v25a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" ${f(TEAL)}/><path d="M14 15h20" ${line(1.8).replace(N, CREAM)}/><circle cx="24" cy="30" r="9" ${f(CREAM)}/><path d="M24 24c-2.500 3-3.500 4.500-3.500 6a3.500 3.500 0 0 0 7 0c0-1.500-1-3-3.500-6z" ${f(LT)}/><path d="M17.500 36.500 30.500 23.500" ${line(2.800)}/>`,
  oj: `<path d="M10 16h24l-3 24a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3z" ${f(AMB)}/><path d="M26 14 31 4" ${line(2.600)}/><circle cx="35" cy="14" r="8" ${f(AMB)}/><circle cx="35" cy="14" r="3.500" ${f(CREAM)}/>`,
  eggs: `<ellipse cx="13" cy="22" rx="6" ry="8" ${f(CREAM)}/><ellipse cx="24" cy="20" rx="6" ry="8" ${f(CREAM)}/><ellipse cx="35" cy="22" rx="6" ry="8" ${f(CREAM)}/><path d="M5 28h38l-3.500 12H8.500z" ${f(TEAL)}/>`,
  bananas: `<g transform="rotate(-24 24 7)"><path d="M20 9C31 11 37 25 30 39c-2 3-6 3-6-1 4-10 2-19-4-24z" ${f(AMB)}/></g><g transform="rotate(24 24 7)"><path d="M20 9C31 11 37 25 30 39c-2 3-6 3-6-1 4-10 2-19-4-24z" ${f(AMB)}/></g><path d="M20 9C31 11 37 25 30 39c-2 3-6 3-6-1 4-10 2-19-4-24z" ${f(AMB)}/><path d="M19.500 11 21 4h5l-1.500 7z" ${f(TEAL)}/>`,
  water: `<rect x="19" y="3" width="10" height="7" rx="2" ${f(TEAL)}/><path d="M17 10h14l4 8v22a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V18z" ${f(CREAM)}/><path d="M13 28c4-3.500 7 3.500 11 0s7 3.500 11 0v12a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3z" ${f(LT)}/>`,
  pasta: `<path d="M15 5Q14 24 16 43M20 4Q19.500 24 20.500 44M25 4V44M30 4Q30.500 24 29.500 44M35 5Q36 24 34 43" stroke="${N}" stroke-width="5.200" stroke-linecap="round" fill="none"/><path d="M15 5Q14 24 16 43M20 4Q19.500 24 20.500 44M25 4V44M30 4Q30.500 24 29.500 44M35 5Q36 24 34 43" stroke="${AMB}" stroke-width="2.600" stroke-linecap="round" fill="none"/><rect x="10" y="20" width="28" height="9" rx="3" ${f(TEAL)}/>`,
  coffee: `<path d="M7 20h26v10a10 10 0 0 1-10 10h-6A10 10 0 0 1 7 30z" ${f(CREAM)}/><path d="M33 23h3a5 5 0 0 1 0 10h-4" ${line()}/><ellipse cx="20" cy="20" rx="13" ry="3.500" ${f(AMB)}/><path d="M15 14c-2.500-3 2.500-4 0-8M24 14c-2.500-3 2.500-4 0-8" ${line(2)}/><path d="M9 43h24" ${line()}/>`,
  toilet: `<rect x="8" y="14" width="32" height="26" rx="6" ${f(CREAM)}/><ellipse cx="24" cy="14" rx="16" ry="6" ${f(CREAM)}/><ellipse cx="24" cy="14" rx="5" ry="2.200" fill="${N}"/><path d="M14 27h20M14 33h20" ${line(1.800).replace(N, LT)}/>`,
  apples: `<path d="M24 16c-5-4-15-2-15 11 0 9 6 17 11 17 2 0 3-1 4-1s2 1 4 1c5 0 11-8 11-17 0-13-10-15-15-11z" ${f(LT)}/><path d="M24 16c0-4 2-7 5-9" ${line(2.600)}/><path d="M27 10c3-3 8-2 9 1-3 2-7 2-9-1z" ${f(TEAL)}/>`,
  tomatoes: `<circle cx="24" cy="27" r="16" ${f(AMB)}/><path d="M24 11l-3.500 5L15 14.500l3.500 4.500L15 24l5.500-1 3.500 4.500 3.500-4.500 5.500 1-3.500-5 3.500-4.500-5.500 1.500z" ${f(TEAL)}/>`,
  rice: `<path d="M6 25h36c0 10-8 17-18 17S6 35 6 25z" ${f(TEAL)}/><path d="M9 25a15 13 0 0 1 30 0z" ${f(CREAM)}/><path d="M17 20h.01M24 16h.01M31 20h.01M21 23h.01M28 23h.01" ${line(2.800)}/>`,
  catfood: `<path d="M10 14h28v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" ${f(TEAL)}/><ellipse cx="24" cy="14" rx="14" ry="4.500" ${f(CREAM)}/><ellipse cx="24" cy="33" rx="6" ry="4.600" ${f(CREAM)}/><circle cx="16.500" cy="26.500" r="2.200" ${f(CREAM)}/><circle cx="22" cy="23.500" r="2.200" ${f(CREAM)}/><circle cx="28" cy="23.500" r="2.200" ${f(CREAM)}/><circle cx="33.500" cy="26.500" r="2.200" ${f(CREAM)}/>`,
  cheese: `<path d="M4 33 42 15v18a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" ${f(AMB)}/><path d="M4 33 42 15 30 10 4 22z" ${f(CREAM)}/><circle cx="14" cy="31" r="2.800" ${f(CREAM)}/><circle cx="26" cy="27" r="2.200" ${f(CREAM)}/><circle cx="34" cy="30" r="3" ${f(CREAM)}/>`,
  chicken: `<path d="M23 28 10 40" stroke="${N}" stroke-width="9" stroke-linecap="round"/><path d="M23 28 10 40" stroke="${CREAM}" stroke-width="4.800" stroke-linecap="round"/><circle cx="8.500" cy="37" r="4" ${f(CREAM)}/><circle cx="12.500" cy="41.500" r="4" ${f(CREAM)}/><path d="M22 6c12-3 21 5 19 16-2 9-11 13-18 8-8-5-12-19-1-24z" ${f(AMB)}/><path d="M26 12c5-1 9 2 9 7" stroke="${CREAM}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  snacks: `<path d="M12 6h24l-2 6v24l2 6H12l2-6V12z" ${f(AMB)}/><path d="M14 12h20M14 36h20" ${line(1.800)}/><circle cx="24" cy="24" r="6.500" ${f(TEAL)}/><path d="M24 20v8M20 24h8" ${line(2).replace(N, CREAM)}/>`,
  dishsoap: `<path d="M18 4h12l2 4h6v5H20v-5h-2z" ${f(TEAL)}/><path d="M16 14h16a3 3 0 0 1 3 3v23a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z" ${f(LT)}/><path d="M13 27h22" ${line(1.800)}/><circle cx="40" cy="22" r="3.600" ${f(CREAM)}/><circle cx="42" cy="31" r="2.400" ${f(CREAM)}/>`,
};

export function productIcon(pid: string, cls = ''): string {
  return `<svg class="pic ${cls}" viewBox="0 0 48 48" aria-hidden="true">${SHAPES[pid] ?? SHAPES.bread}</svg>`;
}
export const PRODUCT_ICON_IDS = Object.keys(SHAPES);
