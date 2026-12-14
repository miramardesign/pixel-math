// Draws what the Pixoo shows, as 64x64 pixels (3 bytes each: red, green,
// blue), row by row from the top left. The same pixels go to the Pixoo and,
// in a desktop browser, to the preview on the page.
import { LARGE, SMALL, eachTextPixel, textWidth } from "./font";
import type { Op, Problem } from "./math";

export const SIZE = 64;

type RGB = [number, number, number];

// One color per kind of problem, matching the phone's buttons.
export const OP_COLORS: Record<Op, RGB> = {
  "+": [64, 160, 255],
  "-": [255, 170, 0],
  "×": [235, 70, 210],
  "÷": [40, 210, 120],
};

const WHITE: RGB = [235, 235, 235];
const GREY: RGB = [110, 110, 110];
const YELLOW: RGB = [255, 220, 40];
const GREEN: RGB = [40, 220, 90];
const RED: RGB = [240, 50, 50];

// What the Pixoo should show.
export type Scene =
  | { kind: "menu" }
  | { kind: "question"; problem: Problem; number: number; total: number; typed: string }
  | { kind: "right"; problem: Problem }
  | { kind: "wrong"; problem: Problem }
  | { kind: "score"; score: number; total: number; op: Op };

const canvas = () => {
  const pixels = new Uint8Array(SIZE * SIZE * 3);
  const set = (x: number, y: number, [r, g, b]: RGB) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    const i = (y * SIZE + x) * 3;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
  };
  const rect = (x: number, y: number, w: number, h: number, color: RGB) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, color);
  };
  const text = (font: typeof LARGE, s: string, x: number, y: number, color: RGB, scale = 1) =>
    eachTextPixel(font, s, x, y, (px, py) => set(px, py, color), scale);
  const centered = (font: typeof LARGE, s: string, y: number, color: RGB, scale = 1) =>
    text(font, s, Math.floor((SIZE - textWidth(font, s, scale)) / 2), y, color, scale);
  const rightAligned = (font: typeof LARGE, s: string, right: number, y: number, color: RGB, scale = 1) =>
    text(font, s, right - textWidth(font, s, scale) + 1, y, color, scale);
  return { pixels, set, rect, text, centered, rightAligned };
};

// A thick line, for the big check mark and cross.
const thickLine = (
  set: (x: number, y: number, c: RGB) => void,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  color: RGB
) => {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps);
    const y = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let dy = 0; dy < width; dy++) for (let dx = 0; dx < width; dx++) set(x + dx, y + dy, color);
  }
};

// The problem itself. Small numbers fit on one line ("5×3", then "= ?").
// Big ones are stacked like in a school notebook:
//    120
//   +115
//   ----
//     ?
const drawProblem = (
  c: ReturnType<typeof canvas>,
  problem: Problem,
  answer: string,
  answerColor: RGB,
  top: number
) => {
  const opColor = OP_COLORS[problem.op];
  const line = `${problem.a}${problem.op}${problem.b}`;
  if (textWidth(LARGE, line, 2) <= 62) {
    const x = Math.floor((SIZE - textWidth(LARGE, line, 2)) / 2);
    c.text(LARGE, `${problem.a}`, x, top + 4, WHITE, 2);
    const opX = x + textWidth(LARGE, `${problem.a}`, 2) + 2;
    c.text(LARGE, problem.op, opX, top + 4, opColor, 2);
    c.text(LARGE, `${problem.b}`, opX + textWidth(LARGE, problem.op, 2) + 2, top + 4, WHITE, 2);
    const eq = `=${answer}`;
    const eqX = Math.floor((SIZE - textWidth(LARGE, eq, 2)) / 2);
    c.text(LARGE, "=", eqX, top + 26, GREY, 2);
    c.text(LARGE, answer, eqX + textWidth(LARGE, "=", 2) + 2, top + 26, answerColor, 2);
    return;
  }
  const right = 54;
  c.rightAligned(LARGE, `${problem.a}`, right, top, WHITE, 2);
  c.rightAligned(LARGE, `${problem.b}`, right, top + 16, WHITE, 2);
  const widest = Math.max(textWidth(LARGE, `${problem.a}`, 2), textWidth(LARGE, `${problem.b}`, 2));
  c.text(LARGE, problem.op, right - widest - 13, top + 16, opColor, 2);
  c.rect(8, top + 32, 48, 1, GREY);
  c.rightAligned(LARGE, answer, right, top + 35, answerColor, 2);
};

export const renderFrame = (scene: Scene): Uint8Array => {
  const c = canvas();

  switch (scene.kind) {
    case "menu": {
      // The four kinds, in the same 2x2 layout as the phone's buttons.
      (["+", "-", "×", "÷"] as Op[]).forEach((op, i) => {
        const x = i % 2 === 0 ? 3 : 35;
        const y = i < 2 ? 3 : 35;
        c.rect(x, y, 26, 26, OP_COLORS[op].map((v) => Math.round(v * 0.25)) as RGB);
        c.text(LARGE, op, x + 8, y + 6, OP_COLORS[op], 2);
      });
      break;
    }

    case "question": {
      c.text(SMALL, `${scene.number}/${scene.total}`, 1, 1, GREY);
      // A progress bar along the top right.
      const barX = 22;
      const barW = SIZE - barX - 1;
      c.rect(barX, 2, barW, 2, [40, 40, 40]);
      c.rect(barX, 2, Math.round((barW * (scene.number - 1)) / scene.total), 2, OP_COLORS[scene.problem.op]);
      drawProblem(c, scene.problem, scene.typed || "?", YELLOW, 10);
      break;
    }

    case "right": {
      // A big green check mark.
      thickLine(c.set, 8, 32, 22, 46, 6, GREEN);
      thickLine(c.set, 22, 46, 52, 12, 6, GREEN);
      break;
    }

    case "wrong": {
      // A small red cross, then the problem with the right answer.
      thickLine(c.set, 27, 1, 35, 9, 2, RED);
      thickLine(c.set, 35, 1, 27, 9, 2, RED);
      drawProblem(c, scene.problem, `${scene.problem.answer}`, GREEN, 12);
      break;
    }

    case "score": {
      // The score, big, then up to five stars.
      const color = OP_COLORS[scene.op];
      c.centered(LARGE, `${scene.score}`, 4, color, 3);
      c.centered(LARGE, `/${scene.total}`, 28, GREY, 2);
      const stars = Math.round((scene.score / scene.total) * 5);
      for (let i = 0; i < 5; i++) drawStar(c.set, 4 + i * 12, 48, i < stars ? YELLOW : [50, 50, 50]);
      break;
    }
  }
  return c.pixels;
};

// An 11x11 pixel star.
const STAR = [
  "00000100000",
  "00001110000",
  "00001110000",
  "11111111111",
  "01111111110",
  "00111111100",
  "00011111000",
  "00111111100",
  "00111011100",
  "01100000110",
  "01000000010",
];
const drawStar = (set: (x: number, y: number, c: RGB) => void, x: number, y: number, color: RGB) =>
  STAR.forEach((row, dy) => [...row].forEach((bit, dx) => bit === "1" && set(x + dx, y + dy, color)));
