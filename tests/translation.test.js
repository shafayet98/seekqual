import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { readBookPage } from "../server/ai.js";
import { request, multipart, cookieFrom } from "./request.js";
process.env.NODE_ENV = "test";
process.env.OPENAI_API_KEY = "translation-test-key";
const { app } = await import("./harness.js");
const { db } = await import("./harness.js");
const image = await sharp({
  create: {
    width: 600,
    height: 800,
    channels: 3,
    background: "#fff",
  },
})
  .jpeg()
  .toBuffer();
const english =
  "The curious reader walked through the garden with a notebook in her pocket. The morning sunshine touched every blossom on the branch. She could hear a robin singing as the spring breeze passed through the trees. There was a secret hidden in the earth, beneath the roots of an ancient tree, and she had come to discover it. The adventure was beginning and she felt a sense of wonder as she looked around the quiet garden.";
const sources = {
  bn: "কৌতূহলী পাঠিকা সকালে বাগানে হাঁটতে গেল। তার পকেটে ছিল একটি ছোট খাতা। সকালের রোদ গাছের ডালে ফুটে থাকা প্রতিটি ফুল ছুঁয়ে যাচ্ছিল। বসন্তের বাতাস গাছের পাতার মধ্যে দিয়ে বয়ে আসছিল আর একটি ছোট পাখি মিষ্টি সুরে গান গাইছিল। পুরোনো গাছটির শিকড়ের নিচে মাটির মধ্যে একটি গোপন রহস্য লুকিয়ে ছিল। সেই রহস্য খুঁজে পেতে সে এখানে এসেছে। চারপাশের শান্ত বাগানের দিকে তাকিয়ে সে বিস্ময়ে ভরে উঠল। নতুন এক অভিযানের শুরুতে তার মনে আনন্দ আর কৌতূহল জেগে উঠল।",
  id: "Pembaca yang penasaran itu berjalan melalui taman dengan sebuah buku catatan di dalam sakunya. Sinar matahari pagi menyentuh setiap bunga yang tumbuh pada dahan pohon. Ia mendengar seekor burung bernyanyi ketika angin musim semi berembus di antara pepohonan. Ada sebuah rahasia yang tersembunyi di dalam tanah di bawah akar pohon tua dan ia datang untuk menemukannya. Petualangan itu baru saja dimulai dan ia merasa takjub ketika melihat sekeliling taman yang tenang dan indah itu.",
  fr: "La lectrice curieuse traversait le jardin avec un carnet dans sa poche. La lumière du matin touchait chaque fleur sur la branche. Elle entendait un petit oiseau chanter pendant que la brise du printemps passait entre les arbres. Un mystère était caché dans la terre sous les racines d'un vieil arbre et elle était venue pour le découvrir. Une aventure commençait et elle ressentait un profond émerveillement en regardant autour de ce jardin calme et paisible.",
  es: "La lectora curiosa caminaba por el jardín con un cuaderno en el bolsillo. La luz de la mañana tocaba cada flor de la rama. Ella podía escuchar un pequeño pájaro cantando mientras la brisa de primavera pasaba entre los árboles. Había un secreto escondido en la tierra bajo las raíces de un árbol antiguo y ella había venido para descubrirlo. La aventura estaba comenzando y sintió una profunda admiración mientras miraba a su alrededor en el tranquilo jardín.",
};
const words = [
  "curious",
  "reader",
  "garden",
  "notebook",
  "pocket",
  "morning",
  "sunshine",
  "blossom",
  "branch",
  "robin",
];
function responseFor(language) {
  return {
    isBookPage: true,
    detectedLanguage: language,
    legible: true,
    containsMath: false,
    reason: "",
    extractedText: sources[language] || english,
    englishText: english,
    title: "Garden discoveries",
    book: "From your bookshelf",
    author: "",
    description: "An adventure through a garden.",
    category: "Nature",
    words: words.map((word) => ({
      word,
      definition: `An original definition for ${word}.`,
      example: `The reader learned the word ${word}.`,
      pronunciation: word,
      partOfSpeech: "noun",
    })),
  };
}
let aiResult = responseFor("en"),
  calls = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  assert.equal(url, "https://api.openai.com/v1/responses");
  calls.push(JSON.parse(options.body));
  return {
    ok: true,
    json: async () => ({
      status: "completed",
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify(aiResult),
            },
          ],
        },
      ],
    }),
  };
};
test.after(() => {
  globalThis.fetch = originalFetch;
  db.close();
});
for (const language of Object.keys(sources)) {
  test(`${language} pages produce English vocabulary from the translated passage`, async () => {
    aiResult = responseFor(language);
    const result = await readBookPage(image, language);
    assert.equal(result.sourceLanguage, language);
    assert.deepEqual(
      result.words.map((w) => w.word),
      words,
    );
    assert.equal(result.extractedText, undefined);
    assert.equal(result.englishText, undefined);
    assert(!JSON.stringify(result).includes(sources[language]));
    assert.match(
      calls.at(-1).input[0].content,
      new RegExp(`\\(${language}\\)`),
    );
    assert(calls.at(-1).text.format.schema.required.includes("englishText"));
  });
}
test("language mismatches, unsupported languages, poor translations, symbols, and invented words are rejected", async () => {
  aiResult = responseFor("es");
  await assert.rejects(
    readBookPage(image, "fr"),
    (e) => e.status === 422 && /Select Spanish/.test(e.message),
  );
  aiResult = {
    ...responseFor("fr"),
    detectedLanguage: "other",
  };
  await assert.rejects(
    readBookPage(image, "fr"),
    (e) => e.status === 422 && /not supported/.test(e.message),
  );
  const count = calls.length;
  for (const language of ["de", "auto", "", "Bengali", ["bn"], null])
    await assert.rejects(
      readBookPage(image, language),
      (e) => e.status === 400,
    );
  assert.equal(
    calls.length,
    count,
    "Unsupported input must not spend an AI call",
  );
  aiResult = {
    ...responseFor("fr"),
    englishText: sources.fr,
  };
  await assert.rejects(readBookPage(image, "fr"), (e) => e.status === 422);
  aiResult = {
    ...responseFor("bn"),
    extractedText: english,
  };
  await assert.rejects(readBookPage(image, "bn"), (e) => e.status === 422);
  aiResult = {
    ...responseFor("fr"),
    extractedText: sources.fr + " x=2 + y=3 ∑ √ { } ".repeat(70),
  };
  await assert.rejects(readBookPage(image, "fr"), (e) => e.status === 422);
  aiResult = {
    ...responseFor("es"),
    words: responseFor("es").words.map((w) => ({
      ...w,
      word: "invented",
    })),
  };
  await assert.rejects(
    readBookPage(image, "es"),
    (e) => e.status === 422 && /enough suitable words/.test(e.message),
  );
});
test("the upload API persists the selected language and keeps source and translation private", async () => {
  const signup = await request(app, "POST", "/api/auth/register", {
    body: {
      name: "Bilingual Reader",
      email: "languages@example.com",
      password: "language-test-password",
    },
  });
  const cookie = cookieFrom(signup);
  const count = calls.length;
  const invalid = await request(app, "POST", "/api/puzzles", {
    ...(await multipart(
      {
        language: "de",
      },
      image,
    )),
    cookie,
  });
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, count);
  aiResult = responseFor("bn");
  const created = await request(app, "POST", "/api/puzzles", {
    ...(await multipart(
      {
        language: "bn",
        difficulty: "easy",
      },
      image,
    )),
    cookie,
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const puzzle = await request(app, "GET", `/api/puzzles/${created.json.id}`, {
    cookie,
  });
  assert.equal(puzzle.json.sourceLanguage, "bn");
  assert(puzzle.json.words.every((w) => /^[A-Z]{4,12}$/.test(w)));
  const stored = await db
    .prepare("SELECT * FROM puzzles WHERE id=?")
    .get(created.json.id);
  assert(!JSON.stringify(stored).includes(english));
  assert(!JSON.stringify(stored).includes(sources.bn));
  assert.equal(JSON.parse(stored.data).sourceLanguage, "bn");
  const feed = await request(app, "GET", "/api/library", {
    cookie,
  });
  assert.equal(feed.json.created[0].sourceLanguage, "bn");
});
