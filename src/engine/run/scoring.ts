// Slay the Spire's run score (GameOverScreen.calcScore/checkScoreBonus).
// The counters live on the run so they survive save/load. Only bonuses the
// original game can actually award are represented here.

import type { ContentBundle } from "../content/defs";
import type { RunState } from "./runState";

export type ScoreRowId =
  | "floors"
  | "enemies"
  | "elite1"
  | "elite2"
  | "elite3"
  | "bosses"
  | "champion"
  | "beyondPerfect"
  | "perfect"
  | "overkill"
  | "combo"
  | "ascension"
  | "poopy"
  | "speedster"
  | "lightSpeed"
  | "highlander"
  | "shiny"
  | "iLikeGold"
  | "rainingMoney"
  | "moneyMoney"
  | "mysteryMachine"
  | "collector"
  | "pauper"
  | "encyclopedian"
  | "librarian"
  | "stuffed"
  | "wellFed"
  | "curses"
  | "heartbreaker";

export interface ScoreRow {
  id: ScoreRowId;
  points: number;
  count?: number;
}

export interface RunScoreState {
  startingMaxHp: number;
  goldGained: number;
  monsterWins: number;
  elites1Slain: number;
  elites2Slain: number;
  elites3Slain: number;
  championsKilled: number;
  bossesSlain: number;
  perfectBosses: number;
  overkill: boolean;
  combo: boolean;
  mysteryRooms: number;
  playTimeMs: number;
}

export interface RunScore {
  rows: ScoreRow[];
  totalScore: number;
}

export function initialScoreState(startingMaxHp: number): RunScoreState {
  return {
    startingMaxHp,
    goldGained: 0,
    monsterWins: 0,
    elites1Slain: 0,
    elites2Slain: 0,
    elites3Slain: 0,
    championsKilled: 0,
    bossesSlain: 0,
    perfectBosses: 0,
    overkill: false,
    combo: false,
    mysteryRooms: 0,
    playTimeMs: 0,
  };
}

/** Lazily supply counters for in-memory states created before scoring existed. */
export function ensureScore(run: RunState): RunScoreState {
  if (!run.score) run.score = initialScoreState(run.maxHp);
  return run.score;
}

/** Only gold actually added to the purse counts; spending and Ectoplasm do not. */
export function addGoldGained(run: RunState, amount: number): void {
  const n = Math.floor(amount);
  if (n > 0) ensureScore(run).goldGained += n;
}

export function addPlayTime(run: RunState, ms: number): void {
  const n = Math.floor(ms);
  if (n > 0) ensureScore(run).playTimeMs += n;
}

/** The original computes `MathUtils.round(tmp * 0.05F * ascension)` in Java
 * floats before adding the bonus. Mirror both the float rounding and the
 * half-up result so ascension scores match at every threshold. */
export function ascensionBonus(base: number, ascension: number): number {
  const scaled = Math.fround(Math.fround(base * Math.fround(0.05)) * ascension);
  return Math.floor(scaled + 0.5);
}

export function scoreRun(run: RunState, bundle: ContentBundle): RunScore {
  // Views must not mutate the game: old fixture/loaded runs without a score
  // use a transient zeroed state here. Gameplay paths call ensureScore first.
  const s = run.score ?? initialScoreState(run.maxHp);
  const rows: ScoreRow[] = [];
  const add = (id: ScoreRowId, points: number, count?: number): void => {
    rows.push(count === undefined ? { id, points } : { id, points, count });
  };

  const floorPoints = run.floor * 5;
  add("floors", floorPoints, run.floor);
  add("enemies", s.monsterWins * 2, s.monsterWins);
  add("elite1", s.elites1Slain * 10, s.elites1Slain);
  if (run.act >= 2) add("elite2", s.elites2Slain * 20, s.elites2Slain);
  if (run.act >= 3) add("elite3", s.elites3Slain * 30, s.elites3Slain);

  let bossPoints = 0;
  for (let i = 0; i < s.bossesSlain; i++) bossPoints += 50 * (i + 1);
  add("bosses", bossPoints, s.bossesSlain);

  let tmp = floorPoints + s.monsterWins * 2 + s.elites1Slain * 10 + s.elites2Slain * 20 + s.elites3Slain * 30 + bossPoints;
  if (s.championsKilled > 0) {
    const points = s.championsKilled * 25;
    tmp += points;
    add("champion", points, s.championsKilled);
  }
  if (s.perfectBosses >= 3) {
    tmp += 200;
    add("beyondPerfect", 200);
  } else if (s.perfectBosses > 0) {
    const points = s.perfectBosses * 50;
    tmp += points;
    add("perfect", points, s.perfectBosses);
  }
  if (s.overkill) {
    tmp += 25;
    add("overkill", 25);
  }
  if (s.combo) {
    tmp += 25;
    add("combo", 25);
  }
  let ascensionPoints = 0;
  if (run.ascension > 0) {
    ascensionPoints = ascensionBonus(tmp, run.ascension);
    tmp += ascensionPoints;
    add("ascension", ascensionPoints, run.ascension);
  }

  let bonusPoints = 0;
  if (run.relics.some((r) => r.defId === "SPIRIT_POOP")) {
    bonusPoints -= 1;
    add("poopy", -1);
  }
  const victory = run.room?.kind === "gameOver" && run.room.victory;
  if (victory) {
    if (s.playTimeMs <= 45 * 60 * 1000) {
      bonusPoints += 50;
      add("lightSpeed", 50);
    } else if (s.playTimeMs <= 60 * 60 * 1000) {
      bonusPoints += 25;
      add("speedster", 25);
    }
  }

  const nonBasic = run.deck
    .map((mc) => bundle.cards.get(mc.defId))
    .filter((d): d is NonNullable<typeof d> => d !== undefined && d.rarity !== "basic");
  if (victory) {
    const ids = nonBasic.map((d) => d.id);
    if (new Set(ids).size === ids.length) {
      bonusPoints += 100;
      add("highlander", 100);
    }
  }
  if (run.relics.length >= 25) {
    bonusPoints += 50;
    add("shiny", 50);
  }
  if (s.goldGained >= 3000) {
    bonusPoints += 75;
    add("iLikeGold", 75, s.goldGained);
  } else if (s.goldGained >= 2000) {
    bonusPoints += 50;
    add("rainingMoney", 50, s.goldGained);
  } else if (s.goldGained >= 1000) {
    bonusPoints += 25;
    add("moneyMoney", 25, s.goldGained);
  }
  if (s.mysteryRooms >= 15) {
    bonusPoints += 25;
    add("mysteryMachine", 25, s.mysteryRooms);
  }

  const copies = new Map<string, number>();
  for (const d of nonBasic) copies.set(d.id, (copies.get(d.id) ?? 0) + 1);
  const sets = [...copies.values()].filter((n) => n >= 4).length;
  if (sets > 0) {
    const points = sets * 25;
    bonusPoints += points;
    add("collector", points, sets);
  }
  if (victory && !run.deck.some((mc) => bundle.cards.get(mc.defId)?.rarity === "rare")) {
    bonusPoints += 50;
    add("pauper", 50);
  }
  if (run.deck.length >= 50) {
    bonusPoints += 50;
    add("encyclopedian", 50);
  } else if (run.deck.length >= 35) {
    bonusPoints += 25;
    add("librarian", 25);
  }
  const hpGain = run.maxHp - s.startingMaxHp;
  if (hpGain >= 30) {
    bonusPoints += 50;
    add("stuffed", 50);
  } else if (hpGain >= 15) {
    bonusPoints += 25;
    add("wellFed", 25);
  }
  const curseCount = run.deck.reduce((n, mc) => n + (bundle.cards.get(mc.defId)?.type === "curse" ? 1 : 0), 0);
  if (curseCount >= 5) {
    bonusPoints += 100;
    add("curses", 100);
  }
  if (victory && run.act >= 4) {
    bonusPoints += 250;
    add("heartbreaker", 250);
  }

  // ScoreBonusStrings describes the bonuses in checkScoreBonus order, while
  // the original victory/defeat screens print them in this order.
  const displayOrder: ScoreRowId[] = [
    "floors",
    "enemies",
    "elite1",
    "elite2",
    "elite3",
    "bosses",
    "poopy",
    "speedster",
    "lightSpeed",
    "highlander",
    "shiny",
    "iLikeGold",
    "rainingMoney",
    "moneyMoney",
    "mysteryMachine",
    "collector",
    "pauper",
    "librarian",
    "encyclopedian",
    "stuffed",
    "wellFed",
    "curses",
    "champion",
    "beyondPerfect",
    "perfect",
    "overkill",
    "combo",
    "ascension",
    "heartbreaker",
  ];
  rows.sort((a, b) => displayOrder.indexOf(a.id) - displayOrder.indexOf(b.id));
  return { rows, totalScore: tmp + bonusPoints };
}
