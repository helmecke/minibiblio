// Insert display-only line breaks while keeping every original character.
export function wrapTitle(title: string): string {
  const chars = Array.from(title);
  const lines: string[] = [];
  let start = 0;
  while (chars.length - start > 30) {
    let hyphen = -1;
    let whitespace = -1;
    for (let i = start; i < Math.min(start + 30, chars.length - 1); i++) {
      if (chars[i] === "-") hyphen = i + 1;
      if (/\s/.test(chars[i])) whitespace = i + 1;
    }
    let end = hyphen - start >= 15 ? hyphen : whitespace;
    if (end <= start) {
      end = start + 30;
      while (end < chars.length && chars[end] !== "-" && !/\s/.test(chars[end])) end++;
      if (end === chars.length) break;
      end++;
    }
    while (end < chars.length && /[^\S\n]/.test(chars[end])) end++;
    if (end === chars.length) break;
    lines.push(chars.slice(start, end).join(""));
    start = end;
  }
  lines.push(chars.slice(start).join(""));
  return lines.join("\n");
}
