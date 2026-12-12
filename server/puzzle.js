import { randomInt } from "node:crypto";

const directions = [
  [0, 1],
  [1, 0],
  [1, 1],
  [0, -1],
  [-1, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
];
const common = new Set(
  "about after again against almost along already also always among another around because before being below between both cannot could during each either enough every everyone everything first from further have having here herself himself into itself just little made make many might more most much must myself never only other ours over same shall should since some something still such than that their theirs them themselves then there these they thing things this those through together under until upon very want were what when where whether which while whom whose will with without would your yourself".split(
    " ",
  ),
);

export function extractCandidates(text) {
  const counts = new Map();
  for (const word of text.toLowerCase().match(/\b[a-z]{4,12}\b/g) || []) {
    if (!common.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[0].length - a[0].length || b[1] - a[1])
    .map(([word]) => word);
}

export function validateProse(text) {
  if (typeof text !== "string") return false;
  const tokens = text.match(/\b[a-zA-Z]+\b/g) || [];
  const nonSpace = text.replace(/\s/g, "");
  const letters = text.match(/[a-zA-Z]/g) || [];
  const math = text.match(/[=+×÷∑∫√{}<>^\\]|\d/g) || [];
  const englishMarkers = (
    text
      .toLowerCase()
      .match(
        /\b(the|and|of|to|a|in|was|is|it|he|she|they|with|that|for|her|his|had)\b/g,
      ) || []
  ).length;
  return (
    tokens.length >= 60 &&
    letters.length / Math.max(nonSpace.length, 1) > 0.8 &&
    math.length / Math.max(nonSpace.length, 1) < 0.04 &&
    englishMarkers / tokens.length > 0.09 &&
    extractCandidates(text).length >= 8
  );
}

export function generatePuzzle(input, difficulty = "medium") {
  const words = [...new Set(input.map((w) => w.toUpperCase()))].filter((w) =>
    /^[A-Z]{4,12}$/.test(w),
  );
  if (words.length < 8 || words.length > 14)
    throw new Error("A puzzle needs 8–14 unique words of 4–12 letters.");
  const size = difficulty === "easy" ? 12 : difficulty === "hard" ? 16 : 14;
  const allowed = difficulty === "easy" ? directions.slice(0, 3) : directions;
  for (let retry = 0; retry < 30; retry++) {
    const grid = Array.from({ length: size }, () => Array(size).fill(""));
    const placements = {};
    let failed = false;
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      let placed = false;
      for (let attempt = 0; attempt < 700; attempt++) {
        const [dr, dc] = allowed[randomInt(allowed.length)];
        const row = randomInt(size),
          col = randomInt(size);
        const cells = Array.from(word, (_, i) => [row + dr * i, col + dc * i]);
        if (
          cells.every(
            ([r, c], i) =>
              r >= 0 &&
              r < size &&
              c >= 0 &&
              c < size &&
              (!grid[r][c] || grid[r][c] === word[i]),
          )
        ) {
          cells.forEach(([r, c], i) => {
            grid[r][c] = word[i];
          });
          placements[word] = cells;
          placed = true;
          break;
        }
      }
      if (!placed) {
        failed = true;
        break;
      }
    }
    if (!failed) {
      grid.forEach((row) =>
        row.forEach((letter, i) => {
          if (!letter) row[i] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[randomInt(26)];
        }),
      );
      return { grid, words, placements, size };
    }
  }
  throw new Error("Could not fit these words. Please try again.");
}

export function getSelection(grid, start, end) {
  if (
    !Array.isArray(start) ||
    !Array.isArray(end) ||
    start.length !== 2 ||
    end.length !== 2 ||
    ![...start, ...end].every(
      (n) => Number.isInteger(n) && n >= 0 && n < grid.length,
    )
  )
    return null;
  const dr = end[0] - start[0],
    dc = end[1] - start[1];
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return null;
  const length = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
  const cells = Array.from({ length }, (_, i) => [
    start[0] + Math.sign(dr) * i,
    start[1] + Math.sign(dc) * i,
  ]);
  return { word: cells.map(([r, c]) => grid[r][c]).join(""), cells };
}
