import { DURATION } from "./score";

type Point = [number, number, number];

export function framing(
  mode: "Tour" | "Overview",
  time: number,
  aspect: number,
): { position: Point; target: Point } {
  // The square base sets the horizontal limit on narrow screens.
  const portrait = Math.min(1, Math.max(0, (1 - aspect) / 0.55));
  const distance = Math.max(26.2, 20 / Math.max(0.3, aspect) + 1.4);
  // A single dolly across the strike bed. Only simulation time moves the tour.
  const phase = mode === "Tour" ? (Math.min(time, DURATION) / DURATION) * Math.PI : 0;
  const close = Math.sin(phase) ** 4;
  const sweep = Math.sin(2 * phase);
  const az = 0.50 - 0.22 * portrait + sweep * 0.16;
  const radius = distance + (11 + 9 * portrait - distance) * close;
  const height = 12.3 + 1.4 * portrait;
  return {
    position: [
      Math.sin(az) * radius,
      height + (7 + 1.4 * portrait - height) * close,
      Math.cos(az) * radius,
    ],
    target: [sweep * 0.8, 4.1 - close * 0.8, 1.35 + close * 1.05],
  };
}
