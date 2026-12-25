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

const colourProperty = /^(--[\w-]+|color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color|-image)?|outline(-color)?|fill|stroke|accent-color|caret-color|scrollbar-color|text-decoration(-color)?|(box|text)-shadow|(backdrop-)?filter)$/;
/** What a colour declaration may hold besides var(): lengths, angles, line styles, gradient directions and these keywords. */
const allowed = /^(-?\d*\.?\d+(px|em|rem|%|deg|turn)?|solid|dashed|dotted|double|wavy|underline|overline|line-through|none|auto|transparent|currentcolor|inherit|inset|to|top|right|bottom|left|at|center|circle|ellipse|from)$/i;
const hue = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const forbidden = [
  ["hex colour", /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi],
  ["colour function", /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi],
  ["Tailwind colour", new RegExp(`(?<![\\w-])(?:text|bg|border(?:-[trblxy])?|outline|fill|stroke|ring|accent|caret|decoration|divide|placeholder|from|via|to)-(?:white|black|(?:${hue})-\\d{2,3})(?![\\w-])`, "g")],
  // text-[red]; a length, a number or var() in brackets is not a colour.
  ["Tailwind arbitrary colour", /(?<![\w-])(?:text|bg|border(?:-[trblxy])?|outline|fill|stroke|ring|accent|caret|decoration|divide|placeholder|from|via|to|(?:drop-|inset-|text-)?shadow)-\[(?:color:)?(?!var\(|--|[-.\d]|length:|color:)[^\]]*\]/g],
  ["Tailwind shadow", /(?<![\w.-])(?:drop-|inset-|text-)?shadow(?:-(?!\[var\(|\(--)[\w[\]#().-]+|(?=[\s"'`;]))/g]
];
const kebab = name => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
const string = /"[^"]*"|'[^']*'|`[^`]*`/g;
/** The colours a style value can take: its strings, not those it is compared with. Without any, the value itself. */
function styleValue(expression) {
  const strings = expression.replace(/[!=]==?\s*("[^"]*"|'[^']*')/g, "").match(string);
  return strings ? strings.map(text => text.slice(1, -1)).join(" ") : expression.replace(/^\s*(undefined|null)\s*$/, "");
}
function declarations(source, script) {
  // Tailwind's arbitrary properties, such as [color:red], in either kind of file.
  const arbitrary = [...source.matchAll(/(?<=[\s"'`:])\[([a-z-]+):([^\]\s]+)\]/g)].map(([, property, value]) => [property, value.replaceAll("_", " ")]);
  if (!script) return [...arbitrary, ...[...source.matchAll(/(?<=[{;]\s*)([a-z0-9-]+)\s*:\s*([^;{}]+)/g)].map(([, property, value]) => [property, value])];
  // Style props, and the colour attributes of icons and SVG.
  return [
    ...arbitrary,
    ...[...source.matchAll(/style=\{[^}]*?\{([^}]*)\}/g)]
      .flatMap(([, body]) => [...body.matchAll(/([\w-]+)["']?\s*:\s*((?:"[^"]*"|'[^']*'|`[^`]*`|[^,"'`])+)/g)])
      .map(([, property, expression]) => [kebab(property), styleValue(expression)]),
    ...[...source.matchAll(/(?<=\s)(color|fill|stroke)="([^"]*)"/g)].map(([, property, value]) => [property, value])
  ];
}
export function violations(path, text) {
  const script = extname(path) !== ".css";
  const source = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(script ? /(?<![:\w])\/\/.*$/gm : /(?!)/g, "");
  const found = forbidden.flatMap(([kind, pattern]) => [...source.matchAll(pattern)].map(match => `${path}: ${kind} ${match[0]}`));
  for (const [property, value] of declarations(source, script)) {
    if (!colourProperty.test(property)) continue;
    // Other filters, such as blur, hold no colour.
    if (property.endsWith("filter") && !value.includes("drop-shadow(")) continue;
    const words = value.replace(/var\([^()]*\)/g, " ").replace(/!important/g, " ")
      .replace(/(repeating-)?(linear|radial|conic)-gradient\(|drop-shadow\(|\)/g, " ").split(/[\s,/]+/).filter(Boolean);
    const rest = words.filter(word => !allowed.test(word));
    if (rest.length) found.push(`${path}: ${property}: ${value.trim()}`);
  }
  return found;
}

// The search itself: each of these has to be found.
for (const [path, text] of [
  ["a.css", ".a{color:white}"], ["a.css", ".a{border:1px solid red}"], ["a.css", ".a{background:#fff}"], ["a.css", ".a{color:oklch(0.5 0.1 200)}"],
  ["a.css", ".a{box-shadow:0 0 4px black}"], ["a.css", ".a{@apply text-white; }"], ["a.css", ".a{@apply shadow-lg; }"],
  ["a.css", ".a{background:linear-gradient(to right, red, var(--bg))}"], ["a.css", ".a{background-image:radial-gradient(circle, red, blue)}"],
  ["a.css", ".a{filter:drop-shadow(0 0 2px black)}"], ["a.css", ".a{text-decoration-color:red}"], ["a.css", ".a{text-decoration:underline red}"],
  ["a.css", ".a{scrollbar-color:gray white}"], ["a.css", ".a{--mark-2:red}"],
  ["a.tsx", '<div className="text-[red]"/>'], ["a.tsx", '<div className="bg-[color:red]"/>'], ["a.tsx", '<div className="p-2 [color:red]"/>'],
  ["a.tsx", '<div className="hover:[background:red]"/>'], ["a.css", ".a{@apply [color:red]; }"],
  ["a.tsx", '<div style={{ color: late ? "red" : "var(--text)" }}/>'], ["a.tsx", '<div style={{ color: late ? undefined : "red" }}/>'],
  ["a.tsx", '<div style={{ color: colour }}/>'], ["a.tsx", '<div style={{ "--mark": "red" }}/>'],
  ["a.tsx", '<div className="text-white"/>'], ["a.tsx", '<div className="p-2 shadow"/>'], ["a.tsx", '<div style={{ color: "white" }}/>'], ["a.tsx", '<X color="red"/>']
]) assert.ok(violations(path, text).length, `the search finds ${text}`);
for (const [path, text] of [
  ["a.css", ".a{border:0;background:none;border-radius:var(--radius);border-collapse:collapse;box-shadow:var(--shadow-float);color:var(--text)}"],
  ["a.css", ".a{background:linear-gradient(90deg, var(--bg) 0%, transparent);filter:blur(2px);text-decoration:underline wavy;scrollbar-color:auto}"],
  ["a.tsx", '<div className="text-[13px] bg-[var(--surface)] text-[color:var(--text)] w-[10rem]" style={{ color: theme === "dark" ? "var(--text)" : undefined }}/>'],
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
