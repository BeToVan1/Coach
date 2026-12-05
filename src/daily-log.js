import { exercises } from "./exercises.js";
import { setupMealPhoto } from "./meal-photo.js";
import { trainingPlan } from "./training-plan.js";
import { entryPrefix as prefix, setupCloudLog } from "./cloud-log.js";

const nutrients = {
  kcal: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
};
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const el = (id) => document.getElementById(id);
const dateKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function nutritionSum(entries, key) {
  const known = entries.map((entry) => entry[key]).filter(Number.isFinite);
  return known.length ? number.format(known.reduce((a, b) => a + b, 0)) : "—";
}

function writeEntry(id, original, entry) {
  const key = prefix() + id;
  if (localStorage.getItem(key) !== original) return false;
  if (entry) localStorage.setItem(key, JSON.stringify(entry));
  else localStorage.removeItem(key);
  return true;
}

export function setupDailyLog() {
  const day = el("log-day");
  const dialog = el("entry-dialog");
  const form = el("entry-form");
  const fields = form.elements;
  const message = el("log-message");
  let draft;
  const planExercise = el("plan-exercise");
  planExercise.onchange = render;
  const resetPhoto = setupMealPhoto((values) => {
    fields.meal.value = values.name.slice(0, 120);
    for (const key of Object.keys(nutrients)) fields[key].value = values[key];
    draft.estimate = values.estimate;
    el("entry-error").textContent = "";
    fields.meal.focus();
  });
  dialog.addEventListener("close", resetPhoto);
  let reviewedId;
  let scheduleSync = () => {};
  try {
    scheduleSync = setupCloudLog(render);
  } catch {
    el("cloud-status").textContent = "Browser storage is unavailable.";
  }
  day.value = dateKey(new Date());
  el("exercise-names").replaceChildren(
    ...Object.values(exercises)
      .filter((exercise) => exercise !== exercises.other)
      .map((exercise) => new Option(exercise.name)),
  );

  function refreshReviewed() {
    el("log-reviewed").textContent =
      reviewedId && localStorage.getItem(prefix() + reviewedId)
        ? "Edit logged set"
        : "Log this set";
  }

  function renderList(id, entries, empty) {
    const list = el(id);
    list.replaceChildren();
    if (!entries.length) list.append(node("li", empty));
    for (const entry of entries) {
      const row = document.createElement("li");
      const details = document.createElement("div");
      details.append(node("strong", entry.name));
      const summary =
        entry.kind === "set"
          ? [
              entry.reps + (entry.reps === 1 ? " rep" : " reps"),
              entry.load == null
                ? null
                : number.format(entry.load) + " " + entry.unit,
            ].filter(Boolean)
          : Object.keys(nutrients)
              .filter((key) => entry[key] != null)
              .map(
                (key) =>
                  number.format(entry[key]) +
                  (key === "kcal"
                    ? " kcal"
                    : " g " + nutrients[key].toLowerCase()),
              );
      details.append(node("p", summary.join(" · ")));
      if (entry.estimate) details.append(node("p", "Estimated portion · " + entry.estimate.grams + " g"));
      if (entry.cue) details.append(node("p", entry.cue));
      const edit = node("button", "Edit");
      edit.setAttribute("aria-label", "Edit " + entry.name);
      edit.onclick = () => editEntry(entry);
      row.append(details, edit);
      list.append(row);
    }
  }

  function render() {
    try {
      const history = Object.keys(localStorage)
        .filter((key) => key.startsWith(prefix()))
        .map((key) => JSON.parse(localStorage.getItem(key)));
      const plan = trainingPlan(history, day.value, planExercise.value);
      planExercise.replaceChildren(...Array.from(plan.names, ([key, name]) => new Option(name, key)));
      if (plan.key) planExercise.value = plan.key;
      el("plan-exercise-label").hidden = !plan.key;
      el("plan-evidence").textContent = plan.evidence || "";
      el("plan-advice").textContent = plan.advice;
      const entries = history
        .filter((entry) => entry?.day === day.value)
        .sort((a, b) => a.created - b.created);
      const sets = entries.filter((entry) => entry.kind === "set");
      const meals = entries.filter((entry) => entry.kind === "meal");
      const reps = sets.reduce((sum, entry) => sum + entry.reps, 0);
      el("workout-total").textContent =
        sets.length +
        (sets.length === 1 ? " set" : " sets") +
        " · " +
        reps +
        (reps === 1 ? " rep" : " reps");
      el("nutrition-total").textContent =
        (meals.length ? nutritionSum(meals, "kcal") : "0") + " kcal";
      const macros = el("macro-totals");
      macros.replaceChildren();
      for (const key of ["protein", "carbs", "fat"]) {
        const value = nutritionSum(meals, key);
        const group = document.createElement("div");
        group.append(
          node("dt", nutrients[key]),
          node(
            "dd",
            value === "—" && meals.length
              ? value
              : (meals.length ? value : "0") + " g",
          ),
        );
        macros.append(group);
      }
      el("macro-note").hidden = !meals.some((entry) =>
        Object.keys(nutrients).some((key) => entry[key] == null),
      );
      renderList("workout-list", sets, "No sets logged for this day.");
      renderList("meal-list", meals, "No meals logged for this day.");
      refreshReviewed();
    } catch {
      message.textContent = "Coach could not read this browser’s log.";
    }
  }

  function editEntry(entry) {
    try {
      const original = localStorage.getItem(prefix() + entry.id);
      draft = { entry: original ? JSON.parse(original) : entry, original };
    } catch {
      message.textContent = "Coach could not open browser storage.";
      return;
    }
    entry = draft.entry;
    draft.estimate = entry.estimate;
    resetPhoto();
    const isSet = entry.kind === "set";
    form.reset();
    el("entry-error").textContent = "";
    el("set-fields").disabled = el("set-fields").hidden = !isSet;
    el("meal-fields").disabled = el("meal-fields").hidden = isSet;
    el("entry-title").textContent =
      (draft.original ? "Edit " : "Log ") + (isSet ? "set" : "meal");
    el("delete-entry").hidden = !draft.original;
    fields.day.value = entry.day;
    if (isSet) {
      fields.exercise.value = entry.name ?? "";
      fields.reps.value = entry.reps ?? "";
      fields.load.value = entry.load ?? "";
      fields.unit.value = entry.unit ?? "lb";
      el("logged-cue").hidden = !entry.cue;
      el("logged-cue").textContent = entry.cue ?? "";
    } else {
      fields.meal.value = entry.name ?? "";
      for (const key of Object.keys(nutrients))
        fields[key].value = entry[key] ?? "";
    }
    dialog.showModal();
    (isSet ? fields.exercise : fields.meal).focus();
  }

  function persist(entry) {
    try {
      if (!writeEntry(draft.entry.id, draft.original, entry)) {
        el("entry-error").textContent =
          "This entry changed in another tab. Cancel and reopen it to continue.";
        return;
      }
    } catch {
      el("entry-error").textContent =
        "Could not save this change. Check the browser’s storage settings and try again.";
      return;
    }
    if (entry) day.value = entry.day;
    dialog.close();
    message.textContent = entry
      ? entry.kind === "set"
        ? "Set saved."
        : "Meal saved."
      : "Entry deleted.";
    render();
    scheduleSync();
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const entry = { ...draft.entry, day: fields.day.value };
    const isSet = entry.kind === "set";
    const name = isSet ? fields.exercise : fields.meal;
    entry.name = name.value.trim();
    if (!entry.name) {
      el("entry-error").textContent = isSet
        ? "Enter an exercise name."
        : "Enter a meal or food name.";
      name.focus();
      return;
    }
    if (isSet) {
      entry.reps = fields.reps.valueAsNumber;
      entry.load = fields.load.value === "" ? null : fields.load.valueAsNumber;
      entry.unit = fields.unit.value;
    } else {
      if (draft.estimate) entry.estimate = draft.estimate;
      for (const key of Object.keys(nutrients))
        entry[key] =
          fields[key].value === "" ? null : fields[key].valueAsNumber;
      if (Object.keys(nutrients).every((key) => entry[key] === null)) {
        el("entry-error").textContent = "Enter calories or at least one macro.";
        fields.kcal.focus();
        return;
      }
    }
    persist(entry);
  };
  el("delete-entry").onclick = () => {
    if (window.confirm("Delete this entry from your log?")) persist(null);
  };
  el("cancel-entry").onclick = () => dialog.close();
  const newEntry = (kind) => ({
    id: crypto.randomUUID(),
    kind,
    day: day.value,
    created: Date.now(),
  });
  el("add-workout").onclick = () => editEntry(newEntry("set"));
  el("add-meal").onclick = () => editEntry(newEntry("meal"));
  function selectDay(value) {
    day.value = value || dateKey(new Date());
    message.textContent = "";
    render();
  }
  day.onchange = () => selectDay(day.value);
  el("log-today").onclick = () => selectDay(dateKey(new Date()));
  function shiftDay(delta) {
    const date = new Date((day.value || dateKey(new Date())) + "T12:00:00");
    date.setDate(date.getDate() + delta);
    selectDay(dateKey(date));
  }
  el("log-prev").onclick = () => shiftDay(-1);
  el("log-next").onclick = () => shiftDay(1);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(prefix())) render();
  });
  return {
    render,
    scheduleSync,
    saveSpoken(command, reviewed) {
      const isMeal = command.action === "log-meal";
      const entry = newEntry(isMeal ? "meal" : "set");
      entry.day = dateKey(new Date());
      let original = null;
      if (isMeal) {
        Object.assign(entry, { name: command.name }, command.values);
      } else {
        if (command.exercise) {
          entry.name = exercises[command.exercise].name;
          entry.reps = command.reps;
        } else {
          if (!reviewed) return null;
          reviewedId ??= entry.id;
          entry.id = reviewedId;
          original = localStorage.getItem(prefix() + reviewedId);
          // Preserve corrections made in the editor when adding weight by voice.
          Object.assign(entry, original ? JSON.parse(original) : reviewed);
        }
        if (command.load !== undefined) {
          entry.load = command.load;
          entry.unit = command.unit;
        }
      }
      if (!writeEntry(entry.id, original, entry))
        throw new Error("Entry changed");
      day.value = entry.day;
      render();
      scheduleSync();
      return entry;
    },
    resetSet() {
      reviewedId = undefined;
      el("log-reviewed").textContent = "Log this set";
    },
    reviewSet(name, reps, cue) {
      const entry = newEntry("set");
      reviewedId ??= entry.id;
      editEntry({
        ...entry,
        id: reviewedId,
        day: dateKey(new Date()),
        name,
        reps,
        cue,
      });
    },
  };
}
