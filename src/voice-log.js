const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const meals = ["breakfast", "lunch", "dinner", "snack", "meal"];
export const logVocabulary = [
  "log this set log that set log my set at for reps repetitions",
  "pound pounds kilogram kilograms kilos",
  "and a hundred thousand point",
  "calories calorie grams gram of protein carbs carbohydrates fat",
  ...meals.map((meal) => "log " + meal),
  ...small.slice(1, 10).map((digit) => digit + " hundred"),
  ...small.slice(1, 10).map((digit) => digit + " thousand"),
  ...tens.flatMap((ten) =>
    small.slice(1, 10).map((digit) => ten + " " + digit),
  ),
  ...small,
  ...tens,
];

function underHundred(text) {
  if (small.includes(text)) return small.indexOf(text);
  const [ten, one, ...extra] = text.split(" ");
  if (!tens.includes(ten) || extra.length) return NaN;
  const units = one === undefined ? 0 : small.indexOf(one);
  if (one !== undefined && (units < 1 || units > 9)) return NaN;
  return (tens.indexOf(ten) + 2) * 10 + units;
}

function underThousand(text) {
  const match = /^(\w+) hundred(?: (?:and )?(.+))?$/.exec(text);
  if (!match) return underHundred(text);
  const hundreds = match[1] === "a" ? 1 : small.indexOf(match[1]);
  if (hundreds < 1 || hundreds > 9) return NaN;
  return hundreds * 100 + (match[2] ? underHundred(match[2]) : 0);
}

function quantity(text) {
  if (/^(?:\d{1,4}(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)) return Number(text);
  const match = /^(.+?)(?: point (\w+(?: \w+)?))?$/.exec(text);
  if (!match) return NaN;
  const thousands = /^(\w+) thousand(?: (?:and )?(.+))?$/.exec(match[1]);
  let whole = underThousand(match[1]);
  if (thousands) {
    const digit = thousands[1] === "a" ? 1 : small.indexOf(thousands[1]);
    if (digit < 1 || digit > 9) return NaN;
    whole = digit * 1000 + (thousands[2] ? underThousand(thousands[2]) : 0);
  }
  if (!match[2]) return whole;
  const digits = match[2].split(" ").map((word) => small.indexOf(word));
  if (digits.some((digit) => digit < 0 || digit > 9)) return NaN;
  return Number(whole + "." + digits.join(""));
}

const mealField =
  /^(.+?)\s*(calories?|kcal|(?:g(?:rams?)?\s*(?:of )?)?(?:protein|carbs|carbohydrates|fat))\b(?:\s+(?:and\s+)?|$)/;

export function parseLog(text, exercises) {
  const meal = /^log (?:my )?(breakfast|lunch|dinner|snack|meal) (.+)$/.exec(
    text,
  );
  if (meal) {
    const values = {};
    let rest = meal[2];
    while (rest) {
      const field = mealField.exec(rest);
      if (!field) return null;
      const key =
        field[2].match(/protein|carbs|carbohydrates|fat$/)?.[0] ?? "kcal";
      const nutrient = key === "carbohydrates" ? "carbs" : key;
      const value = quantity(field[1].trim());
      if (!Number.isFinite(value) || nutrient in values) return null;
      values[nutrient] = value;
      rest = rest.slice(field[0].length);
    }
    return {
      action: "log-meal",
      name: meal[1][0].toUpperCase() + meal[1].slice(1),
      values,
    };
  }
  const [set, weight, ...extra] = text.slice(4).split(" at ");
  if (extra.length) return null;
  let load;
  if (weight !== undefined) {
    const match = /^(.+?)\s*(pounds?|lbs?|kilograms?|kgs?|kilos?)$/.exec(
      weight,
    );
    if (!match) return null;
    const value = quantity(match[1].trim());
    if (!Number.isFinite(value)) return null;
    load = { load: value, unit: match[2].startsWith("k") ? "kg" : "lb" };
  }
  if (/^(?:(?:this|that|my|the) )?set$/.test(set))
    return { action: "log-set", ...load };
  // Exercise names can contain spaces; match the known prefix before reading reps.
  for (const [phrase, exercise] of exercises) {
    if (!set.startsWith(phrase + " ")) continue;
    const count = /^(?:for )?(.+) (?:reps?|repetitions?)$/.exec(
      set.slice(phrase.length + 1),
    );
    const reps = count ? quantity(count[1]) : NaN;
    if (Number.isInteger(reps))
      return { action: "log-set", exercise, reps, ...load };
  }
  return null;
}

function integerWords(value) {
  if (value < 20) return [small[value]];
  if (value < 100) {
    const remainder = value % 10;
    return [
      tens[Math.floor(value / 10) - 2],
      ...(remainder ? [small[remainder]] : []),
    ];
  }
  const scale = value >= 1000 ? 1000 : 100;
  const remainder = value % scale;
  return [
    ...integerWords(Math.floor(value / scale)),
    scale === 1000 ? "thousand" : "hundred",
    ...(remainder ? integerWords(remainder) : []),
  ];
}

export function receiptAudio(entry) {
  const clips = [entry.kind === "meal" ? "meal-logged" : "set-logged"];
  function amount(value, unit) {
    if (!Number.isFinite(value) || value < 0 || value >= 10000) return;
    const [whole, fraction] = String(value).split(".");
    if ((fraction?.length ?? 0) > 2) return;
    const words = integerWords(Number(whole));
    if (fraction)
      words.push("point", ...Array.from(fraction, (d) => small[Number(d)]));
    clips.push(...words.map((word) => "num-" + word), "log-" + unit);
  }
  if (entry.kind === "meal") {
    for (const key of ["kcal", "protein", "carbs", "fat"])
      amount(entry[key], key);
  } else {
    amount(entry.reps, entry.reps === 1 ? "rep" : "reps");
    amount(entry.load, entry.unit);
  }
  return clips;
}
