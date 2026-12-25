import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import assert from "node:assert/strict";

// Headless: the tokens of src/theme.css keep their contrast, and no colour or shadow is written anywhere else.
const theme = (await readFile("src/theme.css", "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
function tokens(selector) {
  const start = theme.indexOf(`${selector} {`);
  assert.ok(start >= 0, `theme.css defines ${selector}`);
  const block = theme.slice(start, theme.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}
const light = tokens(".app");
const dark = { ...light, ...tokens('.app[data-theme="dark"]') };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const grounds = ["bg", "surface", "sidebar", "hover", "accent-bg"];
/** [minimum, foregrounds, backgrounds] of every combination the interface uses. */
const pairs = [
  [4.5, ["text", "muted", "accent"], grounds],
  [4.5, ["on-accent"], ["accent", "accent-hover"]],
  [4.5, ["ok"], ["ok-bg"]],
  [4.5, ["loan"], ["loan-bg", "surface", "hover"]],
  [4.5, ["overdue"], ["overdue-bg", "surface", "hover"]],
  // The focus outline and the borders of inputs, selects and checkboxes. --button-border has no minimum:
  // a button is identified by its text, and the check below keeps that token on buttons.
  [3, ["accent"], grounds],
  [3, ["control-border"], ["bg", "surface", "hover"]]
];
const low = [];
for (const [name, values] of [["light", light], ["dark", dark]]) {
  for (const [minimum, foregrounds, backgrounds] of pairs) {
    for (const foreground of foregrounds) {
      for (const background of backgrounds) {
        const [a, b] = [values[foreground], values[background]];
        assert.match(a ?? "", /^#[0-9a-f]{6}$/i, `${name} ${foreground}`);
        assert.match(b ?? "", /^#[0-9a-f]{6}$/i, `${name} ${background}`);
        if (ratio(a, b) < minimum) low.push(`${name}: ${foreground} on ${background} is ${ratio(a, b).toFixed(2)}:1, below ${minimum}:1`);
      }
    }
  }
}
assert.deepEqual(low, []);

const colourProperty = /^(color|background(-color)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|fill|stroke|accent-color|caret-color|(box|text)-shadow)$/;
/** What a colour declaration may hold besides var(): lengths, line styles and these keywords. */
const allowed = /^(-?\d*\.?\d+(px|em|rem|%)?|solid|dashed|dotted|double|none|transparent|currentcolor|inherit|inset)$/i;
const hue = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const forbidden = [
  ["hex colour", /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi],
  ["colour function", /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi],
  ["Tailwind colour", new RegExp(`(?<![\\w-])(?:text|bg|border(?:-[trblxy])?|outline|fill|stroke|ring|accent|caret|decoration|divide|placeholder|from|via|to)-(?:white|black|(?:${hue})-\\d{2,3})(?![\\w-])`, "g")],
  ["Tailwind shadow", /(?<![\w.-])(?:drop-|inset-|text-)?shadow(?:-(?!\[var\(|\(--)[\w[\]#().-]+|(?=[\s"'`;]))/g]
];
function declarations(source, script) {
  if (!script) return [...source.matchAll(/(?<=[{;]\s*)([a-z-]+)\s*:\s*([^;{}]+)/g)].map(([, property, value]) => [property, value]);
  const kebab = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
  // Style props, and the colour attributes of icons and SVG.
  return [
    ...[...source.matchAll(/style=\{[^}]*?\{([^}]*)\}/g)].flatMap(([, body]) => [...body.matchAll(/(\w+)\s*:\s*["'`]([^"'`]*)["'`]/g)]),
    ...source.matchAll(/(?<=\s)(color|fill|stroke)="([^"]*)"/g)
  ].map(([, property, value]) => [kebab(property), value]);
}
export function violations(path, text) {
  const script = extname(path) !== ".css";
  const source = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(script ? /(?<![:\w])\/\/.*$/gm : /(?!)/g, "");
  const found = forbidden.flatMap(([kind, pattern]) => [...source.matchAll(pattern)].map(match => `${path}: ${kind} ${match[0]}`));
  for (const [property, value] of declarations(source, script)) {
    if (!colourProperty.test(property)) continue;
    const words = value.replace(/var\([^()]*\)/g, " ").replace(/!important/g, " ").split(/[\s,/]+/).filter(Boolean);
    const rest = words.filter(word => !allowed.test(word));
    if (rest.length) found.push(`${path}: ${property}: ${value.trim()}`);
  }
  return found;
}

// The search itself: each of these has to be found.
for (const [path, text] of [
  ["a.css", ".a{color:white}"], ["a.css", ".a{border:1px solid red}"], ["a.css", ".a{background:#fff}"], ["a.css", ".a{color:oklch(0.5 0.1 200)}"],
  ["a.css", ".a{box-shadow:0 0 4px black}"], ["a.css", ".a{@apply text-white; }"], ["a.css", ".a{@apply shadow-lg; }"],
  ["a.tsx", '<div className="text-white"/>'], ["a.tsx", '<div className="p-2 shadow"/>'], ["a.tsx", '<div style={{ color: "white" }}/>'], ["a.tsx", '<X color="red"/>']
]) assert.ok(violations(path, text).length, `the search finds ${text}`);
for (const [path, text] of [
  ["a.css", ".a{border:0;background:none;border-radius:var(--radius);border-collapse:collapse;box-shadow:var(--shadow-float);color:var(--text)}"],
  ["a.css", ".a{@apply shadow-[var(--shadow-float)] bg-[var(--surface)]; }"], ["a.tsx", '<a href="#main" style={{ whiteSpace: "pre" }}/>']
]) assert.deepEqual(violations(path, text), []);

const files = (await readdir("src", { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(css|tsx?)$/.test(entry.name))
  .map(entry => join(entry.parentPath, entry.name).replaceAll("\\", "/"))
  .filter(path => path !== "src/theme.css");
const outside = [], lightlyBordered = [];
for (const path of files) {
  const text = await readFile(path, "utf8");
  outside.push(...violations(path, text));
  for (const [, selectors, body] of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (body.includes("--button-border")) lightlyBordered.push(...selectors.split(",").map(selector => selector.trim()));
  }
}
assert.deepEqual(outside, [], "colours and shadows belong in src/theme.css");
assert.ok(lightlyBordered.length);
assert.deepEqual(lightlyBordered.filter(selector => !/(\.secondary|button)(:[\w-]+(\([^)]*\))?)*$/.test(selector)), [], "only buttons have the light border");
console.log(`Theme: ${files.length} files without own colours or shadows, contrast of both themes passed`);
