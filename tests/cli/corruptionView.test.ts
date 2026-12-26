// Corruption must affect the cost and playability shown for the live hand, not
// only the engine's payment path.

import { test, expect } from "bun:test";
import { buildBaseContentBundle } from "../../src/content/index";
import { createCombatGame, advance, type GameState } from "../../src/engine/game";
import { buildView } from "../../src/cli/state/view";
import { initialUiState } from "../../src/cli/state/uiState";

const bundle = buildBaseContentBundle();

function cardIid(s: GameState, defId: string): number {
  const entry = Object.entries(s.combat!.cards).find(([, c]) => c.defId === defId);
  if (!entry) throw new Error(`${defId} is not in combat`);
  return Number(entry[0]);
}

test("Corruption shows skills at 0 and playable at 0 energy", () => {
  const s = createCombatGame({
    seed: "CORRVIEW",
    bundle,
    character: "IRONCLAD",
    deck: [
      { defId: "CORRUPTION" },
      { defId: "DEFEND_RED" },
      { defId: "STRIKE_RED" },
      { defId: "BASH" },
      { defId: "POMMEL_STRIKE" },
    ],
    monsters: ["JAW_WORM"],
  });
  const c = s.combat!;
  s.run.room = { kind: "combat", floor: 1 };
  c.player.piles.hand = [cardIid(s, "CORRUPTION"), cardIid(s, "DEFEND_RED"), cardIid(s, "STRIKE_RED")];
  c.player.piles.draw = [cardIid(s, "BASH"), cardIid(s, "POMMEL_STRIKE")];
  c.player.piles.discard = [];
  c.player.piles.exhaust = [];

  const ui = { ...initialUiState({ seed: "SPIRE" }), screen: "run" as const };
  const played = advance(
    s,
    { cmd: "playCard", handIdx: c.player.piles.hand.indexOf(cardIid(s, "CORRUPTION")), target: 0 },
    bundle,
  );
  expect(played.combat!.player.energy).toBe(0);
  const view = buildView(played, ui, bundle);
  if (view.screen.kind !== "combat") throw new Error(`expected combat view, got ${view.screen.kind} (${view.mode})`);
  const hand = view.screen.hand;
  const defIndex = played.combat!.player.piles.hand.findIndex(
    (iid) => played.combat!.cards[iid]!.defId === "DEFEND_RED",
  );
  const strikeIndex = played.combat!.player.piles.hand.findIndex(
    (iid) => played.combat!.cards[iid]!.defId === "STRIKE_RED",
  );
  expect(hand[defIndex]!.cost).toBe("0");
  expect(hand[defIndex]!.playable).toBe(true);
  expect(hand[strikeIndex]!.cost).toBe("1");
  expect(hand[strikeIndex]!.playable).toBe(false);
});
