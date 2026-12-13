import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { request, cookieFrom } from "./request.js";
process.env.NODE_ENV = "test";
process.env.OPENAI_API_KEY = "";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { app } = await import("./harness.js");
const { db, auth } = await import("./harness.js");
test("the real React app supports discovery, registration, saving, settings, and vocabulary through its API", async () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: "http://seekquel.test",
      pretendToBeVisual: true,
    },
  );
  const originalFetch = globalThis.fetch;
  const restore = new Map();
  for (const name of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "HTMLInputElement",
    "Event",
    "MouseEvent",
    "KeyboardEvent",
  ]) {
    restore.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      value: dom.window[name],
      configurable: true,
      writable: true,
    });
  }
  window.scrollTo = () => {};
  let cookie = "";
  globalThis.fetch = async (url, options = {}) => {
    const result = await request(app, options.method || "GET", String(url), {
      cookie,
      headers: options.headers,
      body: options.body ? Buffer.from(options.body) : undefined,
    });
    if (result.headers["set-cookie"]) cookie = cookieFrom(result);
    return new Response(result.body, {
      status: result.status,
      headers: {
        "Content-Type": "application/json",
      },
    });
  };
  await mkdir(resolve("node_modules/.cache/seekquel"), {
    recursive: true,
  });
  const output = resolve("node_modules/.cache/seekquel/ui-test.mjs");
  await build({
    entryPoints: ["src/App.jsx"],
    outfile: output,
    bundle: true,
    platform: "browser",
    format: "esm",
    loader: {
      ".css": "empty",
    },
    external: ["react", "react-dom", "react-dom/*"],
    define: {
      "process.env.NODE_ENV": '"test"',
    },
    logLevel: "silent",
  });
  const { default: App } = await import(pathToFileURL(output).href);
  let root = createRoot(document.getElementById("root"));
  async function settle(action = () => {}) {
    await act(async () => {
      await action();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  }
  async function waitFor(predicate, message) {
    for (let i = 0; i < 80; i++) {
      if (predicate()) return;
      await settle();
    }
    assert(predicate(), message);
  }
  function button(label) {
    const b = [...document.querySelectorAll("button")].find(
      (b) =>
        b.textContent.trim() === label ||
        b.getAttribute("aria-label") === label,
    );
    assert(b, `Button missing: ${label}`);
    return b;
  }
  async function click(el) {
    assert(el);
    await settle(() =>
      el.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
  }
  async function input(name, value) {
    const el = document.querySelector(`[name="${name}"]`);
    assert(el, `Input missing: ${name}`);
    await settle(() => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      ).set.call(el, value);
      el.dispatchEvent(
        new Event("input", {
          bubbles: true,
        }),
      );
      el.dispatchEvent(
        new Event("change", {
          bubbles: true,
        }),
      );
    });
  }
  async function navigate(path) {
    await settle(() => {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new dom.window.PopStateEvent("popstate"));
    });
  }
  try {
    await settle(() => root.render(React.createElement(App)));
    assert.match(document.querySelector("h1").textContent, /Every page holds/);
    assert.equal(document.querySelectorAll(".puzzle-card").length, 6);
    assert.equal(
      document.querySelectorAll(".sidebar-note, .value-strip").length,
      0,
    );
    await click(document.querySelector(".topbar .theme-toggle"));
    assert.equal(document.documentElement.dataset.theme, "dark");
    assert.equal(window.localStorage.getItem("seekquel-theme"), "dark");
    assert.equal(
      document
        .querySelector(".topbar .theme-toggle")
        .getAttribute("aria-label"),
      "Switch to light mode",
    );
    await click(button("Nature"));
    assert.equal(document.querySelectorAll(".puzzle-card").length, 1);
    assert.match(
      document.querySelector(".card-title").textContent,
      /A little room to grow/,
    );
    await click(button("All puzzles"));
    assert.equal(document.querySelectorAll(".puzzle-card").length, 6);
    await click(document.querySelector(".puzzle-card .save-button"));
    assert(document.querySelector('[role="dialog"]'));
    await input("name", "DOM Reader");
    await input("email", "dom-reader@example.com");
    await input("password", "a-dom-password");
    assert.equal(
      new dom.window.FormData(document.querySelector(".stack-form")).get(
        "name",
      ),
      "DOM Reader",
    );
    // Native FormData in Node does not accept a DOM form, so use the DOM implementation for submission.
    const nativeFormData = globalThis.FormData;
    globalThis.FormData = dom.window.FormData;
    try {
      await settle(() =>
        document.querySelector(".stack-form").dispatchEvent(
          new Event("submit", {
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
    } finally {
      globalThis.FormData = nativeFormData;
    }
    await waitFor(
      () => !document.querySelector('[role="dialog"]'),
      "Registration should close the dialog after password hashing completes",
    );
    assert.match(cookie, /seekquel_session=/);
    await click(document.querySelector(".puzzle-card .save-button"));
    assert(document.querySelector(".puzzle-card .save-button.is-saved"));
    await navigate("/library");
    assert.equal(document.querySelectorAll(".puzzle-card").length, 1);
    await navigate("/settings");
    assert.equal(document.querySelector('[name="name"]').value, "DOM Reader");
    await navigate("/create");
    assert(document.querySelector('input[type="file"]'));
    assert(button("Create my puzzle").disabled);
    const language = document.querySelector('select[name="language"]');
    assert.deepEqual(
      [...language.options].map((option) => option.textContent),
      ["English", "Bengali", "Indonesian", "French", "Spanish"],
    );
    assert.equal(language.value, "en");
    await settle(() => {
      language.value = "bn";
      language.dispatchEvent(
        new Event("change", {
          bubbles: true,
        }),
      );
    });
    assert.match(
      document.querySelector("#page-language-help").textContent,
      /Bengali page, translate it to English/,
    );
    assert.equal(
      new dom.window.FormData(document.querySelector(".create-panel")).get(
        "language",
      ),
      "bn",
    );
    assert.equal(document.documentElement.dataset.theme, "dark");
    const p = await db
      .prepare("SELECT * FROM puzzles WHERE cover='alice'")
      .get();
    const data = JSON.parse(p.data);
    await navigate(`/puzzle/${p.id}`);
    await click(button("Start exploring"));
    assert(!document.querySelector(".board-start-overlay"));
    for (const word of data.words) {
      const cells = data.placements[word];
      for (const cell of [cells[0], cells.at(-1)]) {
        await settle(() =>
          document
            .querySelector(`[data-cell="${cell.join(",")}"]`)
            .dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
                cancelable: true,
              }),
            ),
        );
      }
      assert(!button(`Learn the meaning of ${word.toLowerCase()}`).disabled);
    }
    assert(document.querySelector(".completion-banner"));
    assert(document.querySelectorAll(".grid-cell.highlighted-cell").length > 0);
    await click(button("Learn the meaning of curious"));
    assert.match(
      document.querySelector(".dictionary-definition").textContent,
      /Eager to know or learn/,
    );
    assert(button("Pronounce curious"));
    await click(button("Close dialog"));
    assert(!document.querySelector('[role="dialog"]'));
    await click(button("Play again"));
    assert(document.querySelector(".board-start-overlay"));
    await act(() => root.unmount());
    root = createRoot(document.getElementById("root"));
    await settle(() => root.render(React.createElement(App)));
    assert.equal(
      document.documentElement.dataset.theme,
      "dark",
      "The saved theme survives a new app session",
    );
    await click(document.querySelector(".topbar .theme-toggle"));
    assert.equal(document.documentElement.dataset.theme, "light");
    assert.equal(window.localStorage.getItem("seekquel-theme"), "light");
    await click(button("Sign out"));
    await click(document.querySelector(".guest-account .btn"));
    await input("name", "Password Reader");
    await input("email", "password-ui@example.com");
    await input("password", "first-password");
    async function submitForm(form) {
      globalThis.FormData = dom.window.FormData;
      try {
        await settle(() => form.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        ));
      } finally {
        globalThis.FormData = nativeFormData;
      }
    }
    await submitForm(document.querySelector(".stack-form"));
    await waitFor(() => !document.querySelector('[role="dialog"]'), "Registration should sign in immediately");
    assert(!document.querySelector(".guest-account"));
    assert(!document.body.textContent.includes("Check your inbox"));
    await navigate("/settings");
    assert.equal(document.querySelector('[name="name"]').value, "Password Reader");
    await input("currentPassword", "first-password");
    await input("newPassword", "changed-ui-password");
    await input("confirmPassword", "changed-ui-password");
    await submitForm(document.querySelector('[name="currentPassword"]').closest("form"));
    await waitFor(() => document.querySelector('[name="currentPassword"]').value === "", "Password change should complete");
    await click(button("Sign out"));
    await click(button("Sign in"));
    assert(!document.body.textContent.includes("Forgot your password?"));
    await input("email", "password-ui@example.com");
    await input("password", "changed-ui-password");
    await submitForm(document.querySelector(".stack-form"));
    await waitFor(() => !document.querySelector('[role="dialog"]'), "Password login should close the dialog");
    assert(!document.querySelector(".guest-account"));
    await click(button("Sign out"));
    for (const path of ["/auth/result?error=link", "/confirm-email?token_hash=old-token", "/reset-password?token=old-token"]) {
      await navigate(path);
      await waitFor(() => window.location.pathname === "/login", "Old email pages should lead to password login");
      assert.equal(window.location.search, "");
      assert(!document.querySelector(".recovery-form"));
      assert(!document.body.textContent.includes("Resend confirmation email"));
      await click(button("Sign in"));
      assert(document.querySelector('input[name="password"]'));
      await click(button("Close dialog"));
    }

  } finally {
    await act(() => root.unmount());
    globalThis.fetch = originalFetch;
    for (const [name, descriptor] of restore) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    dom.window.close();
    db.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
