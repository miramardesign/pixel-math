// The math problems. A round is 20 problems of one kind, starting easy and
// getting harder, up to early middle school: sums up to 120 + 120 and
// times tables up to 12 x 12.

export type Op = "+" | "-" | "×" | "÷";
export const OPS: Op[] = ["+", "-", "×", "÷"];

export type Problem = { a: number; op: Op; b: number; answer: number };

export const QUESTIONS_PER_ROUND = 20;
// The biggest number in a sum (and the biggest number to subtract from).
const MAX_ADD = 120;
// The biggest times table.
const MAX_TABLE = 12;

const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

// level goes from 0 (the first, easiest problem) to 1 (the last, hardest).
const makeProblem = (op: Op, level: number): Problem => {
  // Numbers grow with the level; the low end grows too, so late problems
  // aren't trivially small.
  const top = Math.round(10 + level * (MAX_ADD - 10));
  const bottom = Math.max(1, Math.floor(top * 0.3));
  const table = Math.round(3 + level * (MAX_TABLE - 3));
  const tableBottom = Math.max(2, table - 5);

  switch (op) {
    case "+": {
      const a = rand(bottom, top);
      const b = rand(bottom, top);
      return { a, op, b, answer: a + b };
    }
    case "-": {
      // Never below zero.
      const a = rand(Math.max(2, bottom), top);
      const b = rand(1, a);
      return { a, op, b, answer: a - b };
    }
    case "×": {
      const a = rand(tableBottom, table);
      const b = rand(2, table);
      return Math.random() < 0.5 ? { a, op, b, answer: a * b } : { a: b, op, b: a, answer: a * b };
    }
    case "÷": {
      // Always comes out even: (divisor x answer) ÷ divisor.
      const divisor = rand(Math.max(2, tableBottom), Math.max(2, table));
      const answer = rand(2, table);
      return { a: divisor * answer, op, b: divisor, answer };
    }
  }
};

// A round of problems, easy to hard, never the same problem twice in a row.
export const makeRound = (op: Op): Problem[] => {
  const round: Problem[] = [];
  for (let i = 0; i < QUESTIONS_PER_ROUND; i++) {
    const level = i / (QUESTIONS_PER_ROUND - 1);
    let problem = makeProblem(op, level);
    for (let tries = 0; tries < 10; tries++) {
      const last = round[round.length - 1];
      if (!last || last.a !== problem.a || last.b !== problem.b) break;
      problem = makeProblem(op, level);
    }
    round.push(problem);
  }
  return round;
};

// Answers never need more digits than this (120 + 120 = 240).
export const MAX_ANSWER_DIGITS = 3;
