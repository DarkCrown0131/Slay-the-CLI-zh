import { test, expect, describe } from "bun:test";
import { createCombatGame, advance, type GameState } from "../../src/engine/game";
import { buildBaseContentBundle } from "../../src/content/index";

const bundle = buildBaseContentBundle();

function tongsGame(seed: string, deck: { defId: string; upgrades?: number }[]): GameState {
  return createCombatGame({
    seed,
    bundle,
    character: "IRONCLAD",
    deck,
    relics: ["WARPED_TONGS"],
    monsters: ["JAW_WORM"],
    hp: 200,
    maxHp: 200,
  });
}

function handCards(s: GameState) {
  return s.combat!.player.piles.hand.map((iid) => s.combat!.cards[iid]!);
}

describe("Warped Tongs", () => {
  test("upgrades one eligible card in the opening hand without upgrading the run deck", () => {
    const s = tongsGame("WARPED-TONGS-OPENING", [
      { defId: "STRIKE_RED" },
      { defId: "DEFEND_RED" },
      { defId: "BASH", upgrades: 1 },
      { defId: "PAIN" },
      { defId: "SHRUG_IT_OFF" },
    ]);

    expect(s.combat!.turn).toBe(1);
    const hand = handCards(s);
    expect(hand.length).toBe(5);

    const upgraded = hand.filter((c) => c.defId !== "BASH" && c.upgrades === 1);
    expect(upgraded.length).toBe(1);
    expect(["STRIKE_RED", "DEFEND_RED", "SHRUG_IT_OFF"]).toContain(upgraded[0]!.defId);
    expect(hand.find((c) => c.defId === "BASH")!.upgrades).toBe(1);
    expect(hand.find((c) => c.defId === "PAIN")!.upgrades).toBe(0);
    expect(s.run.deck.map((c) => c.upgrades)).toEqual([0, 0, 1, 0, 0]);
  });

  test("upgrades one new card after each draw until no eligible card remains", () => {
    const initialDeck = [0, 0, 1, 0, 0];
    let s = tongsGame("WARPED-TONGS-TURNS", [
      { defId: "STRIKE_RED" },
      { defId: "DEFEND_RED" },
      { defId: "BASH", upgrades: 1 },
      { defId: "PAIN" },
      { defId: "SHRUG_IT_OFF" },
    ]);

    for (let turn = 1; turn <= 4; turn++) {
      expect(s.combat!.turn).toBe(turn);
      const hand = handCards(s);
      expect(hand.length).toBe(5);
      const upgradedEligible = hand.filter((c) => c.defId !== "BASH" && c.upgrades === 1);
      expect(upgradedEligible.length).toBe(Math.min(turn, 3));
      expect(hand.find((c) => c.defId === "BASH")!.upgrades).toBe(1);
      expect(hand.find((c) => c.defId === "PAIN")!.upgrades).toBe(0);
      expect(s.run.deck.map((c) => c.upgrades)).toEqual(initialDeck);
      if (turn < 4) s = advance(s, { cmd: "endTurn" }, bundle);
    }
  });

  test("can upgrade Searing Blow again on each turn", () => {
    const s = tongsGame("WARPED-TONGS-SEARING", [
      { defId: "SEARING_BLOW" },
      { defId: "BASH", upgrades: 1 },
      { defId: "BASH", upgrades: 1 },
      { defId: "BASH", upgrades: 1 },
      { defId: "BASH", upgrades: 1 },
    ]);
    const searingIid = s.combat!.player.piles.hand.find((iid) => s.combat!.cards[iid]!.defId === "SEARING_BLOW")!;
    expect(s.combat!.cards[searingIid]!.upgrades).toBe(1);

    const next = advance(s, { cmd: "endTurn" }, bundle);
    expect(next.combat!.turn).toBe(2);
    expect(next.combat!.cards[searingIid]!.upgrades).toBe(2);
    expect(next.run.deck[0]!.upgrades).toBe(0);
  });
});
