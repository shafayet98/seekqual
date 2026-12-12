import test from "node:test";
import assert from "node:assert/strict";
import {
  generatePuzzle,
  getSelection,
  validateProse,
} from "../server/puzzle.js";
import { seedPuzzles } from "../server/seeds.js";

test("every target word is placed correctly across all difficulties and many generated grids", () => {
  for (const difficulty of ["easy", "medium", "hard"])
    for (let i = 0; i < 40; i++) {
      const words = seedPuzzles[i % seedPuzzles.length].words;
      const puzzle = generatePuzzle(words, difficulty);
      assert.equal(
        puzzle.grid.length,
        difficulty === "easy" ? 12 : difficulty === "hard" ? 16 : 14,
      );
      assert(
        puzzle.grid.every(
          (row) =>
            row.length === puzzle.size && row.every((c) => /^[A-Z]$/.test(c)),
        ),
      );
      assert.equal(Object.keys(puzzle.placements).length, words.length);
      for (const word of puzzle.words) {
        const cells = puzzle.placements[word];
        assert.equal(cells.map(([r, c]) => puzzle.grid[r][c]).join(""), word);
        assert.equal(
          getSelection(puzzle.grid, cells[0], cells.at(-1)).word,
          word,
        );
        assert.equal(
          getSelection(puzzle.grid, cells.at(-1), cells[0]).word,
          word.split("").reverse().join(""),
        );
        if (difficulty === "easy")
          assert(
            cells.at(-1)[0] >= cells[0][0] && cells.at(-1)[1] >= cells[0][1],
          );
      }
    }
});
test("invalid selections and insufficient words cannot produce puzzles or selections", () => {
  const grid = Array.from({ length: 12 }, () => Array(12).fill("A"));
  for (const [start, end] of [
    [
      [-1, 0],
      [0, 0],
    ],
    [
      [0, 0],
      [12, 0],
    ],
    [
      [0, 0],
      [1, 2],
    ],
    [
      [0.5, 0],
      [1, 1],
    ],
    [null, [1, 1]],
    [
      ["1", 1],
      [1, 1],
    ],
    [
      [0, 0, 0],
      [1, 1],
    ],
  ])
    assert.equal(getSelection(grid, start, end), null);
  assert.throws(() => generatePuzzle(["HELLO", "WORLD"]));
});
test("the second validation layer rejects tiny passages, non-English prose, code, and mathematics", () => {
  assert(!validateProse("The garden was beautiful."));
  assert(!validateProse("x=2 + y=3 ∑ √a {b} 100 ".repeat(60)));
  assert(!validateProse("const array = object.map(x => x + 100); ".repeat(30)));
  assert(
    !validateProse(
      "bonjour jardin fleur petit maison soleil monde rouge ".repeat(20),
    ),
  );
  assert(!validateProse(null));
  assert(validateProse(prose));
});
export const prose =
  "The curious reader walked through the garden with a notebook in her pocket. The morning sunshine touched every blossom on the branch. She could hear a robin singing as the spring breeze passed through the trees. There was a secret hidden in the earth, beneath the roots of an ancient tree, and she had come to discover it. The adventure was beginning and she felt a sense of wonder as she looked around the quiet garden.";
