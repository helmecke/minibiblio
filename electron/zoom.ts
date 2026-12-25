type ZoomInput = { type: string; key: string; code: string; control: boolean; meta: boolean; alt: boolean };

/** Zoom shortcuts the removed application menu used to provide. Returns the new zoom level, if any. */
export function zoomLevel(input: ZoomInput, current: number): number | undefined {
  // Alt is excluded because AltGr reports Control+Alt on Windows.
  if (input.type !== "keyDown" || input.alt || !(input.control || input.meta)) return undefined;
  if (input.key === "+" || input.key === "=" || input.code === "NumpadAdd") return current + 0.5;
  if (input.key === "-" || input.key === "_" || input.code === "NumpadSubtract") return current - 0.5;
  if (input.key === "0" || input.code === "Numpad0") return 0;
  return undefined;
}
