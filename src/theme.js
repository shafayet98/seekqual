import { useEffect, useState } from "react";

export const themeStorageKey = "seekquel-theme";

function preferredTheme() {
  try {
    const saved = window.localStorage.getItem(themeStorageKey);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* Theme switching still works when browser storage is disabled. */
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function useTheme() {
  const [theme, setTheme] = useState(preferredTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#1a211b" : "#f7f7f0");
  }, [theme]);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    function followSystem(event) {
      try {
        const saved = window.localStorage.getItem(themeStorageKey);
        if (saved === "light" || saved === "dark") return;
      } catch {}
      setTheme(event.matches ? "dark" : "light");
    }
    media?.addEventListener("change", followSystem);
    return () => media?.removeEventListener("change", followSystem);
  }, []);
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem(themeStorageKey, next);
    } catch {}
    setTheme(next);
  }
  return { theme, toggleTheme };
}
