// Set the theme before styles paint, including on direct links to puzzle pages.
(function () {
  var theme;
  try {
    theme = window.localStorage.getItem("seekquel-theme");
  } catch (_) {}
  if (theme !== "light" && theme !== "dark") {
    theme =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  }
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#1a211b" : "#f7f7f0");
})();
