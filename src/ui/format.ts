export function money(n: number, decimals = 2): string {
  const v = Math.abs(n);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (n < 0 && Math.round(v * 100) > 0 ? '-$' : '$') + s;
}
export const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const dayName = (ts: number) => new Date(ts).toLocaleDateString('en-US', { weekday: 'short' });
export const dayLong = (ts: number) => new Date(ts).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
export const stamp = (ts: number) => `${dayName(ts)} ${hhmm(ts)}`;
