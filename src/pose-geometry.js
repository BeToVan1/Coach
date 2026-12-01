export function visibleSide(landmarks, exercise) {
  if (!landmarks?.length) return { reason: "No pose detected" };
  const sides = exercise.landmarks.map((ids) => ids.map((i) => landmarks[i]));
  const inFrame = sides.filter((side) =>
    side.every((p) => p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1),
  );
  if (!inFrame.length) return { reason: exercise.outside };
  const score = (side) =>
    Math.min(
      ...side.map(
        (p, i) => (p.visibility ?? 0) - (exercise.visibility?.[i] ?? 0.65),
      ),
    );
  const points = inFrame.sort((a, b) => score(b) - score(a))[0];
  if (score(points) < 0) return { reason: "Low landmark visibility" };
  return { points };
}

export function jointAngle(first, joint, last, width, height) {
  const vector = (p) => [(p.x - joint.x) * width, (p.y - joint.y) * height];
  const [a, b] = [vector(first), vector(last)];
  const length = Math.hypot(...a) * Math.hypot(...b);
  if (length < 1) return null;
  const cosine = (a[0] * b[0] + a[1] * b[1]) / length;
  return (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI;
}
