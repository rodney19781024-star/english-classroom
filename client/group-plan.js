const presets = {
  letters: ["a", "b", "c", "d"],
  shop: ["customer", "seller", "narrator", "reader"],
  travel: ["guide", "tourist", "narrator", "reader"],
  interview: ["host", "guest", "narrator", "reader"],
};

export function practiceBatches(roster) {
  const n = Math.ceil(roster.length / 48);
  return Array.from({ length: n }, (_, i) =>
    roster.slice(
      Math.ceil((i * roster.length) / n),
      Math.ceil(((i + 1) * roster.length) / n),
    ),
  );
}

export function assignRoles(seats, preset) {
  const groups = new Map();
  for (const person of seats) {
    if (!person.team) continue;
    if (!groups.has(person.team)) groups.set(person.team, []);
    groups.get(person.team).push(person);
  }
  for (const group of groups.values()) {
    const roles =
      preset === "rotate"
        ? [...group.slice(1), group[0]].map((p) => p.role)
        : presets[preset];
    group.forEach((p, index) => {
      p.role = roles[index % roles.length];
    });
  }
}

// Reassign only selected seats. The stable source order prevents keyboard
// focus from jumping and keeps a name bound to its original connection.
export function balanceTeams(seats, size, random) {
  const active = seats.filter((s) => s.team);
  if (!active.length) return;
  if (random)
    for (let i = active.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [active[i], active[j]] = [active[j], active[i]];
    }
  const groups = Math.max(
    1,
    Math.min(
      24,
      Math.floor(active.length / 2),
      Math.ceil(active.length / size),
    ),
  );
  let index = 0;
  for (let n = 1; n <= groups; n++) {
    const count =
      Math.floor(active.length / groups) + Number(n <= active.length % groups);
    for (let k = 0; k < count; k++) active[index++].team = n;
  }
  assignRoles(seats, "letters");
}
