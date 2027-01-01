// Product names in sentences. Pure, no DOM.
import { PRODUCT_BY_ID } from './data';

const MANY = new Set(['eggs', 'bananas', 'apples', 'tomatoes', 'snacks']); // names that are plural by themselves
/** The word that fits the product or products in front of it: "Bread goes", "Tomatoes go", "Bread and Milk go". */
export const fit = (pids: string | string[], one: string, many: string) => {
  const l = typeof pids === 'string' ? [pids] : pids;
  return l.length !== 1 || MANY.has(l[0]) ? many : one;
};
/** "Cheese", "Cheese and Rice", "Cheese, Rice and 3 more" */
export function named(pids: string[], max = 3): string {
  const l = pids.map((p) => PRODUCT_BY_ID[p].name);
  if (l.length > max + 1) return `${l.slice(0, max).join(', ')} and ${l.length - max} more`;
  return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
}
