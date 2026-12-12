import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import { app } from "./harness.js";
import { db } from "./harness.js";
import { request } from "./request.js";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};
test.beforeEach(async ({ page }) => {
  // The browser talks to the real Express app through intercepted requests.
  // This works in restricted workspaces that cannot bind localhost ports.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "seekquel.test") return route.abort();
    if (url.pathname.startsWith("/api/")) {
      const req = route.request();
      const result = await request(
        app,
        req.method(),
        `${url.pathname}${url.search}`,
        {
          body: req.postDataBuffer() || undefined,
          headers: {
            ...req.headers(),
            host: "seekquel.test",
          },
        },
      );
      const headers = Object.fromEntries(
        Object.entries(result.headers).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join("\n") : String(value),
        ]),
      );
      return route.fulfill({
        status: result.status,
        headers,
        body: result.body,
      });
    }
    const target =
      url.pathname.startsWith("/assets/") ||
      ["/favicon.svg", "/theme.js"].includes(url.pathname)
        ? resolve("dist", `.${url.pathname}`)
        : resolve("dist/index.html");
    if (!existsSync(target))
      return route.fulfill({
        status: 404,
        body: "Not found",
      });
    return route.fulfill({
      contentType: mime[extname(target)] || "application/octet-stream",
      body: readFileSync(target),
    });
  });
});
test("Discover filters, search, navigation, and page upload fit the viewport", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://seekquel.test/");
  await expect(
    page.getByRole("heading", {
      level: 1,
    }),
  ).toContainText("Every page holds");
  await expect(page.locator(".puzzle-card")).toHaveCount(6);
  await expect(page.locator(".sidebar-note, .value-strip")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "Switch to dark mode",
    })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: `test-results/discover-dark-${info.project.name}.png`,
    fullPage: true,
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByRole("button", {
      name: "Switch to light mode",
    })
    .click();
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  await page.screenshot({
    path: `test-results/discover-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Nature",
      exact: true,
    })
    .click();
  await expect(page.locator(".puzzle-card")).toHaveCount(1);
  await expect(page.locator(".card-title")).toContainText(
    "A little room to grow",
  );
  await page
    .getByRole("button", {
      name: "All puzzles",
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", {
      name: "Search puzzles",
    })
    .fill("stars");
  await expect(page.locator(".puzzle-card")).toHaveCount(1);
  await page
    .getByRole("textbox", {
      name: "Search puzzles",
    })
    .fill("no-match-at-all");
  await expect(
    page.getByRole("heading", {
      name: "No words on this shelf just yet.",
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Explore all puzzles",
    })
    .click();
  await expect(page.locator(".puzzle-card")).toHaveCount(6);
  await page
    .locator(".hero-buttons")
    .getByRole("link", {
      name: "Create a puzzle",
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
    }),
  ).toContainText("Give your page");
  await expect(
    page.getByRole("button", {
      name: "Create my puzzle",
    }),
  ).toBeDisabled();
  await expect(page.getByLabel("Page language")).toHaveValue("en");
  await expect(page.getByLabel("Page language").locator("option")).toHaveText([
    "English",
    "Bengali",
    "Indonesian",
    "French",
    "Spanish",
  ]);
  await page.getByLabel("Page language").selectOption("bn");
  await expect(page.locator("#page-language-help")).toContainText(
    "Bengali page, translate it to English",
  );
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  await page.screenshot({
    path: `test-results/create-${info.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("account creation, saved library, profile settings, and sign out work", async ({
  page,
}, info) => {
  await page.goto("http://seekquel.test/");
  await expect(page.locator(".puzzle-card")).toHaveCount(6);
  await page
    .locator(".puzzle-card")
    .first()
    .getByRole("button", {
      name: /Save/,
    })
    .click();
  await expect(
    page.getByRole("dialog", {
      name: "Create your account",
    }),
  ).toBeVisible();
  await page
    .getByLabel("Your name", {
      exact: true,
    })
    .fill("Browser Reader");
  await page
    .getByLabel("Email address", {
      exact: true,
    })
    .fill(`${info.project.name}-${Date.now()}@example.com`);
  await page
    .getByLabel("Password", {
      exact: true,
    })
    .fill("a-browser-password");
  await page
    .getByRole("button", {
      name: "Create account",
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .locator(".puzzle-card")
    .first()
    .getByRole("button", {
      name: /Save/,
    })
    .click();
  await expect(
    page
      .locator(".puzzle-card")
      .first()
      .getByRole("button", {
        name: /Unsave/,
      }),
  ).toBeVisible();
  await page.goto("http://seekquel.test/library");
  await expect(page.locator(".puzzle-card")).toHaveCount(1);
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  await page.goto("http://seekquel.test/settings");
  await page
    .getByLabel("Your name", {
      exact: true,
    })
    .fill("A Curious Browser");
  await page
    .getByLabel("A little about you")
    .fill("Reading between the lines.");
  await page
    .getByRole("button", {
      name: "Save changes",
    })
    .click();
  await expect(page.getByRole("status")).toContainText("Your profile feels");
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  await page.screenshot({
    path: `test-results/settings-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("link", {
      name: "View your profile",
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
    }),
  ).toHaveText("A Curious Browser");
  await expect(
    page.getByText("Reading between the lines.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  if (info.project.use.viewport.width < 768) {
    await page
      .getByRole("button", {
        name: "Open navigation",
      })
      .click();
  }
  await page
    .getByRole("button", {
      name: "Sign out",
      exact: true,
    })
    .click();
  await expect(page.locator(".guest-account")).toBeVisible();
});
test("a reader can solve a puzzle and open definitions with touch or keyboard", async ({
  page,
}, info) => {
  const p = await db.prepare("SELECT * FROM puzzles WHERE cover='alice'").get();
  const puzzle = JSON.parse(p.data);
  await page.goto(`http://seekquel.test/puzzle/${p.id}`);
  await page
    .getByRole("button", {
      name: "Start exploring",
    })
    .click();
  await expect(page.locator(".board-start-overlay")).toHaveCount(0);
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    info.project.use.viewport.width,
  );
  for (const word of puzzle.words) {
    const cells = puzzle.placements[word];
    const start = page.locator(`[data-cell="${cells[0].join(",")}"]`);
    const end = page.locator(`[data-cell="${cells.at(-1).join(",")}"]`);
    if (info.project.use.hasTouch) {
      await start.tap();
      await end.tap();
    } else {
      await start.focus();
      await start.press("Enter");
      await end.focus();
      await end.press("Enter");
    }
    await expect(
      page.getByRole("button", {
        name: `Learn the meaning of ${word.toLowerCase()}`,
      }),
    ).toBeEnabled();
  }
  await expect(
    page.getByRole("heading", {
      name: "Look at all the words you found.",
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Learn the meaning of curious",
    })
    .click();
  await expect(
    page.getByRole("dialog", {
      name: "Learn the word curious",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Eager to know or learn something."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Pronounce curious",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/definition-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Close dialog",
    })
    .click();
  await page.screenshot({
    path: `test-results/completed-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Play again",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Start exploring",
    }),
  ).toBeVisible();
});
