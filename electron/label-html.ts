/**
 * The printed label sheets. Each page is one drawing in millimetres, which places everything exactly; HTML boxes would
 * be rounded to screen pixels. Only the title is HTML, for its ellipsis, and it lies within the inset of its label.
 */
import { inventoryNumber, moduleWidth, placement, pageCount, positionsOn, POINT, SPINE_LINE_HEIGHT, spineLines, symbolModules, type LabelCopy, type LabelKind, type Sheet } from "../src/labels";
import { barWidths } from "./code128";
import { escape } from "./summary-html";

const textSize = 8 * POINT, textLine = textSize * 1.25, gap = 0.7, tallestBars = 15;

const style = `@page{size:A4;margin:0}html,body{margin:0;padding:0;color:#000;background:#fff}
.page{position:relative;width:210mm;height:297mm;overflow:hidden;break-after:page}.page:last-child{break-after:auto}
svg{display:block;fill:#000}text{white-space:pre}
.spine{font-family:Consolas,monospace;font-weight:700;text-anchor:middle}
.number{font-family:"Segoe UI",sans-serif;text-anchor:middle}
.title{position:absolute;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:center;font:600 8pt "Segoe UI",sans-serif;line-height:${textLine}mm;height:${textLine}mm}`;

const n = (value: number) => Number(value.toFixed(4));

/** A label of its own coordinates; what would cross its edge is cut off. */
const label = (x: number, y: number, sheet: Sheet, content: string) =>
  `<svg x="${n(x)}" y="${n(y)}" width="${sheet.width}" height="${sheet.height}" viewBox="0 0 ${sheet.width} ${sheet.height}" overflow="hidden">${content}</svg>`;

function spine(copy: LabelCopy, sheet: Sheet): { drawing: string } {
  const { lines, size } = spineLines(copy.callNumber!, sheet);
  const em = size * POINT, line = em * SPINE_LINE_HEIGHT;
  const top = (sheet.height - lines.length * line) / 2;
  // Consolas rises 0.74 em above its baseline.
  const drawing = lines.map((text, index) => `<text class="spine" x="${n(sheet.width / 2)}" y="${n(top + index * line + (line - em) / 2 + 0.74 * em)}" font-size="${n(em)}">${escape(text)}</text>`).join("");
  return { drawing };
}

function barcode(copy: LabelCopy, sheet: Sheet): { drawing: string; title: { top: number } } {
  const number = inventoryNumber(copy);
  const module = moduleWidth(sheet, number.length)!;
  const height = Math.min(tallestBars, sheet.height - 2 * (sheet.insetTop + textLine + gap));
  const top = (sheet.height - height) / 2 - gap - textLine;
  let x = (sheet.width - symbolModules(number.length) * module) / 2 + 10 * module;
  const bars = barWidths(number)!.map((modules, index) => {
    const bar = index % 2 ? "" : `<rect x="${n(x)}" y="${n(top + textLine + gap)}" width="${n(modules * module)}" height="${n(height)}"/>`;
    x += modules * module;
    return bar;
  }).join("");
  const text = `<text class="number" x="${n(sheet.width / 2)}" y="${n(top + textLine + 2 * gap + height + 0.75 * textLine)}" font-size="${n(textSize)}">${escape(number.trim())}</text>`;
  return { drawing: bars + text, title: { top } };
}

/** `copies` are those the plan gave a label, in its order. */
export function labelHtml(copies: readonly LabelCopy[], kind: LabelKind, sheet: Sheet, start: number, outlines: boolean): string {
  const pages = Array.from({ length: pageCount(sheet, start, copies.length) }, (_, page) => ({
    drawing: outlines ? Array.from({ length: positionsOn(sheet) }, (_, position) => {
      const { x, y } = placement(sheet, 1, position);
      // Inside the edge, so that the outline of a label never reaches into its neighbour.
      return `<rect x="${n(x + 0.05)}" y="${n(y + 0.05)}" width="${n(sheet.width - 0.1)}" height="${n(sheet.height - 0.1)}" fill="none" stroke="#000" stroke-width="0.1"/>`;
    }).join("") : "",
    titles: "", page
  }));
  copies.forEach((copy, index) => {
    const { page, x, y } = placement(sheet, start, index);
    const made: { drawing: string; title?: { top: number } } = kind === "spine" ? spine(copy, sheet) : barcode(copy, sheet);
    pages[page].drawing += label(x, y, sheet, made.drawing);
    if (made.title) pages[page].titles += `<div class="title" style="left:${n(x + sheet.insetSide)}mm;top:${n(y + made.title.top)}mm;width:${n(sheet.width - 2 * sheet.insetSide)}mm">${escape(copy.title)}</div>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><title>labels</title><style>${style}</style></head><body>${
    pages.map(({ drawing, titles }) => `<div class="page"><svg width="210mm" height="297mm" viewBox="0 0 210 297">${drawing}</svg>${titles}</div>`).join("")
  }</body></html>`;
}
