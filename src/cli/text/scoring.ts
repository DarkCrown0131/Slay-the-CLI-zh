// Chinese names for the score bonuses, taken from the game's official
// Simplified Chinese localization (ScoreBonusStrings). Only bonuses the
// original game can actually award are listed.

import type { ScoreRow, ScoreRowId } from "../../engine/run/scoring";

const SCORE_LABELS: Record<ScoreRowId, string> = {
  floors: "攀爬的楼层",
  enemies: "杀死的敌人",
  elite1: "塔底 精英击杀",
  elite2: "城市 精英击杀",
  elite3: "深处 精英击杀",
  bosses: "打败Boss",
  champion: "勇士",
  beyondPerfect: "全面完胜",
  perfect: "完胜",
  overkill: "虐杀",
  combo: "连续技",
  ascension: "进阶",
  poopy: "便便",
  speedster: "高速",
  lightSpeed: "光速",
  highlander: "独一无二",
  shiny: "亮闪闪的好东西",
  iLikeGold: "真的好喜欢钱啊",
  rainingMoney: "下钱雨啦",
  moneyMoney: "好多好多钱",
  mysteryMachine: "寻谜问道",
  collector: "卡牌收藏者",
  pauper: "平淡是真",
  encyclopedian: "百科全书",
  librarian: "图书管理员",
  stuffed: "饕餮",
  wellFed: "饱餐",
  curses: "诅咒！",
  heartbreaker: "碎心者",
};

/** Bonuses whose original settlement row carries the run's progress count. */
const COUNTED: ReadonlySet<ScoreRowId> = new Set<ScoreRowId>([
  "floors",
  "enemies",
  "elite1",
  "elite2",
  "elite3",
  "bosses",
  "champion",
  "perfect",
  "ascension",
  "iLikeGold",
  "rainingMoney",
  "moneyMoney",
  "mysteryMachine",
  "collector",
]);

export function scoreRowLabel(row: ScoreRow): string {
  const name = SCORE_LABELS[row.id];
  return COUNTED.has(row.id) && row.count !== undefined ? `${name} (${row.count})` : name;
}

/** Signed points as printed next to a score row. */
export function scorePointsText(points: number): string {
  return points >= 0 ? `+${points}` : String(points);
}

/** hh:mm:ss for the run clock. Hours are never truncated. */
export function formatPlayTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
