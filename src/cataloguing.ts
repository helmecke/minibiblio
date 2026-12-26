const text = new Intl.Collator("de", { numeric: true });
const standardNumber = /^\s*(\d+)\s*\/\s*(\d{4}|\d{1,2})\s*$/;

/** Year and number of an inventory number of the form number/year; undefined for any other. */
function parts(value: string, today: Date): [number, number] | undefined {
  const match = standardNumber.exec(value);
  if (!match) return;
  const [, number, year] = match;
  // A short year is the generator's year % 100: above today's it is from the last century.
  const full = year.length === 4 ? Number(year) : Number(year) + (Number(year) > today.getFullYear() % 100 ? 1900 : 2000);
  return [full, Number(number)];
}

/** Numbers of the form number/year by year, then number, before all others; those in natural text order. Different texts never tie. */
export function compareInventoryNumbers(a: string, b: string, today = new Date()): number {
  const left = parts(a, today), right = parts(b, today);
  // The collator takes "1/26" and "01/26" for equal, so the text itself decides last.
  const natural = text.compare(a, b) || Number(a > b) - Number(a < b);
  if (!left || !right) return Number(!left) - Number(!right) || natural;
  return left[0] - right[0] || left[1] - right[1] || natural;
}
