import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const script = readFileSync(
  new URL("../public/theme.js", import.meta.url),
  "utf8",
);
for (const [name, saved, systemDark, expected] of [
  ["uses the system dark preference on the first visit", null, true, "dark"],
  ["uses light when the system prefers it", null, false, "light"],
  [
    "restores an explicit dark preference before the app paints",
    "dark",
    false,
    "dark",
  ],
  [
    "restores an explicit light preference over system dark",
    "light",
    true,
    "light",
  ],
  ["ignores an invalid stored preference", "unexpected", true, "dark"],
]) {
  test(name, () => {
    const dom = new JSDOM(
      '<html><head><meta name="theme-color" content="#f7f7f0"></head><body></body></html>',
      { url: "https://seekquel.test", runScripts: "outside-only" },
    );
    try {
      dom.window.matchMedia = () => ({ matches: systemDark });
      if (saved) dom.window.localStorage.setItem("seekquel-theme", saved);
      dom.window.eval(script);
      assert.equal(dom.window.document.documentElement.dataset.theme, expected);
      assert.equal(
        dom.window.document.querySelector('meta[name="theme-color"]').content,
        expected === "dark" ? "#1a211b" : "#f7f7f0",
      );
    } finally {
      dom.window.close();
    }
  });
}
test("theme initialization still works when storage is unavailable", () => {
  const dom = new JSDOM("<html><body></body></html>", {
    runScripts: "outside-only",
  });
  try {
    dom.window.matchMedia = () => ({ matches: true });
    dom.window.eval(script);
    assert.equal(dom.window.document.documentElement.dataset.theme, "dark");
  } finally {
    dom.window.close();
  }
});
