import reference from "./food-reference.json" with { type: "json" };

const words = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
const indexed = reference.map((row) => ({
  row,
  terms: words(row[0]),
  base: words(row[0].split(",")[0]).join(" "),
}));

export function findFoods(query) {
  const search = words(query);
  if (!search.length) return [];
  const phrase = search.join(" ");
  function rank(item) {
    const generic = /, (NFS|raw)$/i.test(item.row[0]);
    return (
      (item.base === phrase ? 4 : 0) +
      (item.terms[0] === search[0] ? 2 : 0) +
      Number(generic)
    );
  }
  return indexed
    .filter(({ terms }) => search.every((s) => terms.includes(s)))
    .sort(
      (a, b) =>
        rank(b) - rank(a) ||
        a.terms.length - b.terms.length ||
        a.row[0].localeCompare(b.row[0]),
    )
    .slice(0, 50)
    .map((item) => item.row);
}

export function portionEstimate(row, grams) {
  if (!row || !Number.isFinite(grams) || grams <= 0 || grams > 10000)
    return null;
  const scale = (value) => Math.round(((value * grams) / 100) * 10) / 10;
  return {
    name: row[0].replace(/\bNFS\b/g, "unspecified type"),
    kcal: Math.round((row[2] * grams) / 100),
    protein: scale(row[3]),
    carbs: scale(row[4]),
    fat: scale(row[5]),
    estimate: { fdcId: row[1], grams },
  };
}

let loading;
export async function classifyFood(image) {
  if (!loading)
    loading = (async () => {
      const { FilesetResolver, ImageClassifier } = await import(
        "@mediapipe/tasks-vision"
      );
      const wasm = await FilesetResolver.forVisionTasks("/wasm");
      return ImageClassifier.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: "/food.tflite" },
        runningMode: "IMAGE",
        displayNamesLocale: "en",
        maxResults: 4,
        scoreThreshold: 0.1,
      });
    })().catch((error) => {
      loading = undefined;
      throw error;
    });
  const classifier = await loading;
  const categories =
    classifier.classify(image).classifications[0]?.categories || [];
  return categories
    .map((c) => c.displayName)
    .filter((n) => n && !n.startsWith("/") && !n.startsWith("__"));
}
