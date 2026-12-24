import { describe, expect, test } from "bun:test";
import { createRun, type GameState } from "../../src/engine/game";
import { buildBaseContentBundle } from "../../src/content";
import type { CardId, RelicId } from "../../src/engine/core/ids";
import type { MasterCard, RelicState } from "../../src/engine/run/runState";
import {
  addGoldGained,
  addPlayTime,
  ascensionBonus,
  ensureScore,
  scoreRun,
} from "../../src/engine/run/scoring";

const bundle = buildBaseContentBundle();

function card(defId: string): MasterCard {
  return { defId: defId as CardId, upgrades: 0, misc: 0, bottled: false };
}

function relic(defId: string): RelicState {
  return { defId: defId as RelicId, counter: 0 };
}

function makeRun(ascension = 0): GameState {
  return createRun({ seed: "SCORETEST", bundle, character: "IRONCLAD", ascension });
}

function finish(run: GameState["run"], victory: boolean): void {
  run.room = { kind: "gameOver", victory };
}

describe("run scoring", () => {
  test("base progress rows use the original values and display order", () => {
    const g = makeRun();
    g.run.floor = 10;
    g.run.act = 2;
    const s = ensureScore(g.run);
    s.monsterWins = 5;
    s.elites1Slain = 2;
    s.elites2Slain = 1;
    s.bossesSlain = 2;

    const result = scoreRun(g.run, bundle);
    expect(result.rows.map((r) => [r.id, r.points, r.count])).toEqual([
      ["floors", 50, 10],
      ["enemies", 10, 5],
      ["elite1", 20, 2],
      ["elite2", 20, 1],
      ["bosses", 150, 2],
    ]);
    expect(result.totalScore).toBe(250);
  });

  test("awards applicable bonuses once with the original precedence", () => {
    const g = makeRun(5);
    const s = ensureScore(g.run);
    g.run.floor = 50;
    g.run.act = 3;
    g.run.maxHp = s.startingMaxHp + 30;
    s.monsterWins = 3;
    s.elites1Slain = 1;
    s.elites2Slain = 2;
    s.elites3Slain = 1;
    s.bossesSlain = 3;
    s.championsKilled = 1;
    s.perfectBosses = 1;
    s.overkill = true;
    s.combo = true;
    s.mysteryRooms = 15;
    g.run.deck = [
      ...Array.from({ length: 4 }, () => card("POMMEL_STRIKE")),
      ...Array.from({ length: 41 }, () => card("DEFEND_RED")),
      ...["DOUBT", "REGRET", "SHAME", "PAIN", "PARASITE"].map(card),
    ];
    g.run.relics = Array.from({ length: 25 }, () => relic("BURNING_BLOOD"));
    addGoldGained(g.run, 3000);
    addPlayTime(g.run, 45 * 60 * 1000);
    finish(g.run, true);

    const result = scoreRun(g.run, bundle);
    expect(result.totalScore).toBe(1426);
    expect(result.rows.map((r) => r.id)).toEqual([
      "floors",
      "enemies",
      "elite1",
      "elite2",
      "elite3",
      "bosses",
      "lightSpeed",
      "shiny",
      "iLikeGold",
      "mysteryMachine",
      "collector",
      "pauper",
      "encyclopedian",
      "stuffed",
      "curses",
      "champion",
      "perfect",
      "overkill",
      "combo",
      "ascension",
    ]);
    expect(result.rows.find((r) => r.id === "ascension")).toEqual({ id: "ascension", points: 190, count: 5 });
    expect(result.rows.find((r) => r.id === "collector")).toEqual({ id: "collector", points: 25, count: 1 });
    expect(result.rows.find((r) => r.id === "iLikeGold")).toEqual({ id: "iLikeGold", points: 75, count: 3000 });
  });

  test("the lower-tier rewards are exclusive; victory relics and max HP bonuses respect thresholds", () => {
    const g = makeRun(0);
    const s = ensureScore(g.run);
    g.run.floor = 1;
    g.run.act = 1;
    g.run.maxHp = s.startingMaxHp + 15;
    s.monsterWins = 1;
    s.perfectBosses = 3;
    // Six distinct non-basic cards, plus four distinct curses. No duplicates
    // and no rare, so Highlander and Pauper apply while Curses! does not.
    g.run.deck = [
      ...["CLEAVE", "POMMEL_STRIKE", "CLOTHESLINE", "THUNDERCLAP", "TRUE_GRIT", "BURNING_PACT"].map(card),
      ...["DOUBT", "REGRET", "SHAME", "PAIN"].map(card),
    ];
    g.run.relics = [relic("SPIRIT_POOP"), ...Array.from({ length: 24 }, () => relic("BURNING_BLOOD"))];
    addGoldGained(g.run, 2000);
    addPlayTime(g.run, 45 * 60 * 1000 + 1);
    finish(g.run, true);

    const result = scoreRun(g.run, bundle);
    const ids = result.rows.map((r) => r.id);
    expect(result.rows.find((r) => r.id === "beyondPerfect")).toEqual({ id: "beyondPerfect", points: 200 });
    expect(result.rows.find((r) => r.id === "poopy")).toEqual({ id: "poopy", points: -1 });
    expect(result.rows.find((r) => r.id === "speedster")).toEqual({ id: "speedster", points: 25 });
    expect(result.rows.find((r) => r.id === "wellFed")).toEqual({ id: "wellFed", points: 25 });
    expect(ids).toContain("highlander");
    expect(ids).toContain("shiny");
    expect(ids).toContain("rainingMoney");
    expect(ids).toContain("pauper");
    expect(ids).toContain("poopy");
    expect(ids).not.toContain("perfect");
    expect(ids).not.toContain("lightSpeed");
    expect(ids).not.toContain("iLikeGold");
    expect(ids).not.toContain("stuffed");
    expect(ids).not.toContain("curses");
    expect(ids).not.toContain("librarian");
    expect(ids).not.toContain("encyclopedian");
    expect(ids).not.toContain("collector");
    expect(result.totalScore).toBe(506);
  });

  test("basic cards never make a Collector set, rare cards break Pauper, and losers miss victory bonuses", () => {
    const g = makeRun();
    g.run.deck = [
      card("OFFERING"),
      card("POMMEL_STRIKE"),
      card("POMMEL_STRIKE"),
      ...Array.from({ length: 4 }, () => card("STRIKE_RED")),
    ];
    finish(g.run, false);

    const defeat = scoreRun(g.run, bundle);
    expect(defeat.rows.map((r) => r.id)).toEqual(["floors", "enemies", "elite1", "bosses"]);
    expect(defeat.totalScore).toBe(0);

    finish(g.run, true);
    const victory = scoreRun(g.run, bundle);
    expect(victory.rows.map((r) => r.id)).not.toContain("highlander");
    expect(victory.rows.map((r) => r.id)).not.toContain("pauper");
  });

  test("the four bonuses the game never awards are not represented", () => {
    const g = makeRun();
    g.run.deck = ["ALCHEMIST", "CHEATER", "MINIMALIST", "ON_MY_OWN_TERMS"].map(card);
    finish(g.run, true);
    const ids = scoreRun(g.run, bundle).rows.map((r) => r.id);
    expect(ids).not.toContain("alchemist");
    expect(ids).not.toContain("cheater");
    expect(ids).not.toContain("minimalist");
    expect(ids).not.toContain("onMyOwnTerms");
  });

  test("missing score counters are read as zero without mutating an old or fixture state", () => {
    const g = makeRun();
    delete g.run.score;
    const before = JSON.stringify(g.run);
    expect(scoreRun(g.run, bundle).totalScore).toBe(0);
    expect(g.run.score).toBeUndefined();
    expect(JSON.stringify(g.run)).toBe(before);
  });

  test("ascension bonus mirrors the original float half-up round", () => {
    expect(ascensionBonus(761, 5)).toBe(190);
    expect(ascensionBonus(10, 1)).toBe(1);
    expect(ascensionBonus(9, 1)).toBe(0);
    expect(ascensionBonus(0, 20)).toBe(0);
  });
});
