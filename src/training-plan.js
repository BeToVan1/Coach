const norm = (name) => name.trim().toLowerCase();
const weightKg = (set) => set.load * (set.unit === "lb" ? 0.45359237 : 1);
function comparable(a, b) {
  if (a.load == null || b.load == null) return a.load == null && b.load == null;
  return Math.abs(weightKg(a) - weightKg(b)) <= 0.05;
}

export function trainingPlan(history, day, selected) {
  const sets = history
    .filter((s) => s?.kind === "set" && s.day <= day && s.name?.trim())
    .sort((a, b) => b.day.localeCompare(a.day) || b.created - a.created);
  const names = new Map();
  for (const set of sets) {
    if (!names.has(norm(set.name))) names.set(norm(set.name), set.name);
  }
  const key = names.has(selected) ? selected : names.keys().next().value;
  const matching = sets.filter((s) => norm(s.name) === key);
  const last = matching[0];
  if (!last)
    return { names, advice: "Log a set to get a next-session suggestion." };
  const load =
    last.load == null ? "load unrecorded" : last.load + " " + last.unit;
  const evidence =
    last.day + " · " + last.name + " · " + last.reps + " reps · " + load;
  const result = { names, key, evidence };
  if (last.reps === 0)
    return {
      ...result,
      advice:
        "Check the replay or correct the count before planning from this attempt.",
    };
  if (key === "power clean" || key === "running jump") {
    return {
      ...result,
      advice: last.cue
        ? "Revisit your last cue: " + last.cue
        : key === "power clean"
          ? "Film the catch through the standing finish and compare it with your last set."
          : "Film the final two steps and takeoff from the side, then compare the plant and arm swing.",
    };
  }
  const prior = matching.find(
    (s) => s.day < last.day && comparable(last, s) && s.reps > 0,
  );
  if (!prior)
    return {
      ...result,
      advice:
        "Use " +
        last.reps +
        " reps as a baseline. Log another session at the same resistance to compare.",
    };
  result.evidence += " · Previous: " + prior.reps + " reps on " + prior.day;
  if (last.load == null)
    return {
      ...result,
      advice:
        "Repeat the setup and compare clean reps. Record any added weight so Coach can compare resistance.",
    };
  if (last.reps < prior.reps)
    return {
      ...result,
      advice:
        "Repeat the last load and aim to match your last clean set before adding weight.",
    };
  return {
    ...result,
    advice:
      "If the last set felt controlled, try one more clean rep at " +
      load +
      ". Keep the same target if it was a grind.",
  };
}
