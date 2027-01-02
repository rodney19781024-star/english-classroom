function available(p) {
  return !p.attributes.voice || p.attributes.voice === "quiet";
}

// The SFU carries the server-issued order through teacher reconnects. Older
// participants without a timestamp retain their relative connection order.
export function raisedHands(people) {
  return people
    .filter((p) => available(p) && p.attributes.hand === "yes")
    .sort(
      (a, b) =>
        (Number(a.attributes.handAt) || 0) - (Number(b.attributes.handAt) || 0),
    );
}

export function rollCall(random = Math.random) {
  const seen = new Set();
  let previous;
  return {
    pick(people) {
      const volunteers = raisedHands(people);
      const list = volunteers.length ? volunteers : people.filter(available);
      if (!list.length) return;
      let pool = list.filter((p) => !seen.has(p.identity));
      if (!pool.length) {
        for (const p of list) seen.delete(p.identity);
        pool = list;
      }
      if (pool.length > 1) pool = pool.filter((p) => p.identity !== previous);
      return pool[Math.floor(random() * pool.length)];
    },
    called(identity) {
      seen.add(identity);
      previous = identity;
    },
  };
}
