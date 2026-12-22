// Regression tests for the reward screen after a boss relic pickup and for
// the rest-site message once the site has been spent.

import { describe, expect, test } from "bun:test";
import { advance, createRun } from "../../src/engine/game";
import { buildBaseContentBundle } from "../../src/content";
import { buildView } from "../../src/cli/state/view";
import { initialUiState } from "../../src/cli/state/uiState";
import { renderFrame } from "../../src/cli/render/frame";
import { THEME_PLAIN } from "../../src/cli/render/theme";
import { stripAnsi } from "../../src/cli/term/ansi";

const bundle = buildBaseContentBundle();

function runUi(seed: string, character: "IRONCLAD" | "DEFECT") {
  return { ...initialUiState({ seed, character }), screen: "run" as const };
}

function takeBossRewardsUntilTinyHouse() {
  let s = createRun({ seed: "TINYREWARDS", bundle, character: "DEFECT" });
  s.run.room = {
    kind: "rewards",
    source: "boss",
    entries: [
      { kind: "gold", amount: 98, taken: false },
      { kind: "potion", id: "FRUIT_JUICE", taken: false },
      { kind: "card", group: 0, id: "RAINBOW", rarity: "rare", upgraded: false, taken: false },
      { kind: "card", group: 0, id: "MACHINE_LEARNING", rarity: "rare", upgraded: false, taken: false },
      { kind: "card", group: 0, id: "HYPERBEAM", rarity: "rare", upgraded: false, taken: false },
      { kind: "bossRelic", group: 1, id: "COFFEE_DRIPPER", taken: false },
      { kind: "bossRelic", group: 1, id: "TINY_HOUSE", taken: false },
      { kind: "bossRelic", group: 1, id: "SNECKO_EYE", taken: false },
    ],
  };
  for (const i of [0, 1, 2]) s = advance(s, { cmd: "takeReward", i }, bundle);
  return advance(s, { cmd: "takeReward", i: 6 }, bundle);
}

describe("Tiny House rewards after the boss relic is taken", () => {
  test("only the pickup's fresh rewards remain on the boss screen", () => {
    const s = takeBossRewardsUntilTinyHouse();
    if (s.run.room?.kind !== "rewards") throw new Error("expected rewards");
    expect(s.run.room.source).toBe("boss");
    expect(s.run.room.entries.some((e) => e.taken)).toBe(false);
    expect(s.run.room.entries.filter((e) => e.kind === "gold")).toEqual([{ kind: "gold", amount: 50, taken: false }]);
    expect(s.run.room.entries.filter((e) => e.kind === "potion").length).toBe(1);
    expect(s.run.room.entries.filter((e) => e.kind === "card").length).toBe(3);
    expect(s.run.relics.map((r) => r.defId)).toContain("TINY_HOUSE");
  });

  test("the fresh rewards render as a reward panel, not a paginated leftover list", () => {
    const s = takeBossRewardsUntilTinyHouse();
    const view = buildView(s, runUi("TINYREWARDS", "DEFECT"), bundle);
    if (view.screen.kind !== "rewards") throw new Error("expected rewards");
    expect(view.screen.rows.map((r) => r.type)).toEqual(["single", "single", "group"]);
    expect(view.screen.list.pages).toBe(1);
    expect(view.screen.list.total).toBe(6); // 50 gold, potion, three cards, continue
    expect(view.screen.rows.flatMap((r) => (r.type === "single" ? [r.note] : r.items.map((it) => it.note)))).toEqual([null, null, null, null, null]);

    const plain = renderFrame(view, { cols: 132, rows: 45 }, THEME_PLAIN).map(stripAnsi);
    const text = plain.join("\n");
    expect(text).toContain("战利品 - 首领");
    expect(text).toContain("50 金币");
    expect(text).toContain("进入下一幕");
    expect(text).not.toContain("已拾取");
    expect(text).not.toContain("98 金币");
    expect(text).not.toContain("第 1/2 页");
  });
});

describe("the rest site after it has been used", () => {
  test("shows the spent message in Chinese", () => {
    let s = createRun({ seed: "RESTUSED", bundle, character: "IRONCLAD" });
    s.run.hp = 30;
    s.run.room = { kind: "rest", used: false };
    s = advance(s, { cmd: "restOption", kind: "rest" }, bundle);
    const view = buildView(s, runUi("RESTUSED", "IRONCLAD"), bundle);
    if (view.screen.kind !== "rest") throw new Error("expected rest");
    expect(view.screen.intro).toEqual(["你已经使用过这个休整处了。"]);

    const text = renderFrame(view, { cols: 80, rows: 24 }, THEME_PLAIN).map(stripAnsi).join("\n");
    expect(text).toContain("你已经使用过这个休整处了。");
    expect(text).not.toContain("already used");
    expect(text).toContain("继续");
  });
});
