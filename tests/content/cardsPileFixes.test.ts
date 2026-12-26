// Regressions for cards that move cards between piles or change their costs.
// The base bundle lets a single fight exercise cards from several colors.

import { test, expect, describe } from "bun:test";
import { buildBaseContentBundle } from "../../src/content/index";
import { createCombatGame, advance, type GameState } from "../../src/engine/game";
import type { CharacterId } from "../../src/engine/core/ids";

const bundle = buildBaseContentBundle();

interface DeckEntry {
  defId: string;
  upgrades?: number;
}

function combat(character: CharacterId, deck: (string | DeckEntry)[], seed = "PILEFIX"): GameState {
  return createCombatGame({
    seed,
    bundle,
    character,
    deck: deck.map((d) => (typeof d === "string" ? { defId: d } : d)),
    monsters: ["JAW_WORM"],
  });
}

const handNames = (s: GameState): string[] =>
  s.combat!.player.piles.hand.map((iid) => s.combat!.cards[iid]!.defId);

const pileNames = (s: GameState, pile: "draw" | "hand" | "discard" | "exhaust"): string[] =>
  s.combat!.player.piles[pile].map((iid) => s.combat!.cards[iid]!.defId);

function cardIid(s: GameState, defId: string): number {
  const entry = Object.entries(s.combat!.cards).find(([, c]) => c.defId === defId);
  if (!entry) throw new Error(`${defId} is not in the combat`);
  return Number(entry[0]);
}

/** Replace all four piles with an exact layout; every deck card must be placed. */
function layout(
  s: GameState,
  piles: Partial<Record<"draw" | "hand" | "discard" | "exhaust", string[]>>,
): void {
  const cards = s.combat!.cards;
  const byDef = new Map<string, number[]>();
  for (const [iid, c] of Object.entries(cards)) {
    const ids = byDef.get(c.defId) ?? [];
    ids.push(Number(iid));
    byDef.set(c.defId, ids);
  }
  const player = s.combat!.player;
  for (const pile of ["draw", "hand", "discard", "exhaust"] as const) {
    player.piles[pile] = [];
  }
  for (const pile of ["draw", "hand", "discard", "exhaust"] as const) {
    for (const defId of piles[pile] ?? []) {
      const iid = byDef.get(defId)?.pop();
      if (iid === undefined) throw new Error(`no unused ${defId} for ${pile}`);
      player.piles[pile].push(iid);
    }
  }
  for (const [defId, ids] of byDef) {
    if (ids.length > 0) throw new Error(`layout left ${ids.length} ${defId} unplaced`);
  }
}

function playDef(s: GameState, defId: string, target = 0): GameState {
  const idx = handNames(s).indexOf(defId);
  if (idx === -1) throw new Error(`${defId} not in hand: ${handNames(s).join(",")}`);
  return advance(s, { cmd: "playCard", handIdx: idx, target }, bundle);
}

function chooseDef(s: GameState, defId: string): GameState {
  const req = s.pending?.request;
  if (!req || req.kind !== "cards") throw new Error("no pending card choice");
  const idx = req.iids.indexOf(cardIid(s, defId));
  if (idx === -1) throw new Error(`${defId} is not an offered choice`);
  return advance(s, { cmd: "choose", indices: [idx] }, bundle);
}

describe("PAIN follows the card in hand", () => {
  test("triggers after Hologram pulls it from the discard pile without drawing", () => {
    let s = combat("DEFECT", ["PAIN", "HOLOGRAM", "STRIKE_BLUE", "DEFEND_BLUE", "ZAP"]);
    layout(s, { hand: ["HOLOGRAM", "STRIKE_BLUE"], discard: ["PAIN"], exhaust: ["DEFEND_BLUE", "ZAP"] });
    s = playDef(s, "HOLOGRAM");
    expect(s.pending).toBeNull(); // one discard candidate resolves automatically
    expect(handNames(s)).toContain("PAIN");
    const hp = s.run.hp;
    s = playDef(s, "STRIKE_BLUE");
    expect(s.run.hp).toBe(hp - 1);
  });

  test("stops triggering once Setup returns it to the draw pile", () => {
    let s = combat("SILENT", ["PAIN", "SETUP", "STRIKE_GREEN", "DEFEND_GREEN"]);
    layout(s, { hand: ["SETUP", "PAIN", "STRIKE_GREEN", "DEFEND_GREEN"] });
    s = playDef(s, "SETUP");
    s = chooseDef(s, "PAIN");
    expect(handNames(s)).not.toContain("PAIN");
    expect(pileNames(s, "draw")[0]).toBe("PAIN");
    const hp = s.run.hp;
    s = playDef(s, "STRIKE_GREEN");
    expect(s.run.hp).toBe(hp);
  });
});

describe("Setup and Forethought discount only positive base costs", () => {
  test("Setup does not make an X-cost card free", () => {
    let s = combat("SILENT", ["SETUP", "SKEWER", "STRIKE_GREEN", "DEFEND_GREEN"]);
    layout(s, { hand: ["SETUP", "SKEWER", "DEFEND_GREEN"], discard: ["STRIKE_GREEN"] });
    s = playDef(s, "SETUP");
    s = chooseDef(s, "SKEWER");
    const top = s.combat!.cards[s.combat!.player.piles.draw[0]!]!;
    expect(top.defId).toBe("SKEWER");
    expect(top.freeToPlayOnce).toBe(false);
  });

  test("Forethought does not make an X-cost card free", () => {
    let s = combat("IRONCLAD", ["FORETHOUGHT", "SKEWER", "STRIKE_RED", "DEFEND_RED"]);
    layout(s, { hand: ["FORETHOUGHT", "SKEWER", "STRIKE_RED"], draw: ["DEFEND_RED"] });
    s = playDef(s, "FORETHOUGHT");
    s = chooseDef(s, "SKEWER");
    const draw = s.combat!.player.piles.draw;
    const bottom = s.combat!.cards[draw[draw.length - 1]!]!;
    expect(bottom.defId).toBe("SKEWER");
    expect(bottom.freeToPlayOnce).toBe(false);
  });
});

describe("pile retrieval respects costs, hand size and reach", () => {
  test("All for One ignores a skill discounted by Corruption", () => {
    let s = combat("DEFECT", [
      { defId: "CORRUPTION", upgrades: 1 },
      "ALL_FOR_ONE",
      "CLAW",
      "LEAP",
    ]);
    layout(s, { hand: ["CORRUPTION", "ALL_FOR_ONE"], discard: ["CLAW", "LEAP"] });
    s.combat!.player.energy = 10; // isolate the cost filter
    s = playDef(s, "CORRUPTION");
    s = playDef(s, "ALL_FOR_ONE");
    expect(handNames(s)).toContain("CLAW");
    expect(handNames(s)).not.toContain("LEAP");
    expect(pileNames(s, "discard")).toContain("LEAP");
  });

  test("upgraded Seek sends a card over the hand limit to the discard pile", () => {
    let s = combat("DEFECT", [
      { defId: "SEEK", upgrades: 1 },
      ...Array.from({ length: 9 }, () => "STRIKE_BLUE"),
      "DEFEND_BLUE",
      "ZAP",
      "DUALCAST",
    ]);
    layout(s, {
      hand: ["SEEK", ...Array(9).fill("STRIKE_BLUE")],
      draw: ["DEFEND_BLUE", "ZAP", "DUALCAST"],
    });
    s = playDef(s, "SEEK", 0);
    const req = s.pending?.request;
    if (!req || req.kind !== "cards") throw new Error("Seek should offer a choice");
    expect(req.iids.length).toBe(3);
    s = advance(s, { cmd: "choose", indices: [0, 1] }, bundle);
    expect(pileNames(s, "hand").length).toBe(10);
    expect(pileNames(s, "discard").length).toBe(1);
  });

  test("Violence sends pulls that overflow the hand to the discard pile", () => {
    let s = combat("IRONCLAD", [
      "VIOLENCE",
      ...Array(11).fill("STRIKE_RED"),
      "DEFEND_RED",
    ]);
    layout(s, {
      hand: ["VIOLENCE", ...Array(9).fill("STRIKE_RED")],
      draw: ["STRIKE_RED", "STRIKE_RED", "DEFEND_RED"],
    });
    s = playDef(s, "VIOLENCE");
    expect(pileNames(s, "hand").length).toBe(10);
    expect(pileNames(s, "draw")).toEqual(["DEFEND_RED"]);
    expect(pileNames(s, "discard")).toEqual(["STRIKE_RED"]);
  });

});
