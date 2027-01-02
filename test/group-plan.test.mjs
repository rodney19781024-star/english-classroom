import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanceTeams,
  assignRoles,
  practiceBatches,
} from "../client/group-plan.js";

const seats = (n) =>
  Array.from({ length: n }, (_, i) => ({
    target: "id" + i,
    team: 1,
    role: "a",
  }));
test("large classes reach every connected speaker once, without a one-person last round", () => {
  for (const n of [0, 1, 2, 47, 48, 49, 95, 96, 97, 143, 195]) {
    const roster = seats(n);
    const batches = practiceBatches(roster);
    assert.equal(batches.length, Math.ceil(n / 48));
    assert.deepEqual(batches.flat(), roster);
    for (const batch of batches)
      assert.ok(batch.length <= 48 && (n === 1 || batch.length >= 2));
  }
});
test("balanced teams avoid a student alone, respect exclusions and assign distinct roles", () => {
  for (const size of [2, 3, 4])
    for (let n = 2; n <= 48; n++) {
      const list = seats(n + 1);
      list[0].team = 0;
      balanceTeams(list, size);
      const teams = new Set(list.map((p) => p.team));
      teams.delete(0);
      const groups = [...teams].map((id) => list.filter((s) => s.team === id));
      const sizes = groups.map((g) => g.length);
      assert.equal(list[0].team, 0);
      assert.ok(teams.size <= 24);
      assert.equal(
        sizes.reduce((a, b) => a + b),
        n,
      );
      assert.ok(Math.min(...sizes) >= 2 && Math.max(...sizes) <= 4);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
      for (const g of groups)
        assert.equal(g.length, new Set(g.map((m) => m.role)).size);
    }
});
test("reshuffle changes groups without moving identities; a role swap preserves teams", () => {
  const list = seats(5);
  balanceTeams(list, 2);
  const old = list.map((p) => p.team);
  balanceTeams(list, 2, () => 0);
  assert.deepEqual(
    list.map((p) => p.target),
    seats(5).map((p) => p.target),
  );
  assert.notDeepEqual(
    list.map((p) => p.team),
    old,
  );
  const membership = list.map((p) => p.team);
  assignRoles(list, "shop");
  const first = list.filter((m) => m.team === 1);
  assert.deepEqual(
    first.map((p) => p.role),
    ["customer", "seller", "narrator"],
  );
  assignRoles(list, "rotate");
  assert.deepEqual(
    first.map((p) => p.role),
    ["seller", "narrator", "customer"],
  );
  assert.deepEqual(
    list.map((p) => p.team),
    membership,
  );
});
