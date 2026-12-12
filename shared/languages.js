export const pageLanguages = Object.freeze({
  en: "English",
  bn: "Bengali",
  id: "Indonesian",
  fr: "French",
  es: "Spanish",
});

export const isPageLanguage = (value) =>
  typeof value === "string" && Object.hasOwn(pageLanguages, value);
