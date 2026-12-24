// Game-over screen: the result banner, the clock and run context, the earned
// score rows in two columns, the total, and the two fixed actions.

import type { GameOverView } from "../state/view";
import { GAME_OVER_SCORE_PAGE_ITEMS } from "../state/view";
import type { Theme } from "./theme";
import { C } from "./theme";
import { padClip, center } from "./widgets";
import { visibleWidth } from "../term/ansi";

type ScoreItem = GameOverView["scoreRows"][number];

function scoreCell(item: ScoreItem, colW: number, theme: Theme): string {
  const ptsW = visibleWidth(item.pointsText);
  const labelW = Math.max(0, colW - ptsW - 1);
  const label = padClip(item.label, labelW);
  const color = item.points < 0 ? C.bad : C.good;
  return `${label} ${theme.fg(color, item.pointsText)}`;
}

function buttonBox(
  key: string | null,
  label: string,
  sub: string | null,
  focused: boolean,
  inner: number,
  theme: Theme,
  accent: string,
): string[] {
  const plain = ` ${key ?? " "}  ${label}`;
  const text = focused ? theme.bold(theme.fg(accent, plain)) : plain;
  const edge = theme.fg(focused ? accent : C.dim, "+" + "-".repeat(inner) + "+");
  const bar = theme.fg(focused ? accent : C.dim, "|");
  const hint = sub !== null ? theme.dim(sub) : "";
  return [
    edge,
    `${bar}${padClip(center(text, inner), inner)}${bar}`,
    `${bar}${padClip(center(hint, inner), inner)}${bar}`,
    edge,
  ];
}

export function renderGameOver(
  screen: GameOverView,
  width: number,
  height: number,
  theme: Theme,
  accent: string = C.current,
): string[] {
  const color = screen.victory ? C.gold : C.bad;
  const content: string[] = [];

  content.push(center(theme.bold(theme.fg(color, `===  ${screen.title}  ===`)), width));
  content.push("");
  content.push(center(theme.dim(screen.subtitle), width));
  content.push("");

  // Hero and clock first, then the remaining run context. The normal view has
  // three stats, so this is two balanced lines.
  const maxMeta = Math.max(10, width - 4);
  const clock = `用时 ${screen.elapsed}`;
  const meta: string[] = [];
  if (screen.stats.length === 0) {
    meta.push(clock);
  } else {
    const first = `${screen.stats[0]}  |  ${clock}`;
    if (visibleWidth(first) <= maxMeta) meta.push(first);
    else {
      meta.push(screen.stats[0]!);
      meta.push(clock);
    }
    for (let i = 1; i < screen.stats.length; i += 2) {
      meta.push(screen.stats.slice(i, i + 2).join("    "));
    }
  }
  for (const line of meta) content.push(center(theme.dim(line), width));
  content.push("");

  // Two columns; only the last row can have a lone left-hand entry. Points
  // stay right-aligned inside their column so the values form a clean edge.
  const gap = 4;
  const colW = Math.max(12, Math.min(40, Math.floor((width - 4 - gap) / 2)));
  const tableW = colW * 2 + gap;
  const tableLeft = Math.max(0, Math.floor((width - tableW) / 2));
  const start = screen.scorePage * GAME_OVER_SCORE_PAGE_ITEMS;
  const pageItems = screen.scoreRows.slice(start, start + GAME_OVER_SCORE_PAGE_ITEMS);
  for (let r = 0; r < pageItems.length; r += 2) {
    const left = scoreCell(pageItems[r]!, colW, theme);
    const right = pageItems[r + 1] ? scoreCell(pageItems[r + 1]!, colW, theme) : " ".repeat(colW);
    content.push(" ".repeat(tableLeft) + left + " ".repeat(gap) + right);
  }

  if (screen.scorePages > 1) {
    const pager = `第 ${screen.scorePage + 1}/${screen.scorePages} 页  [n/b/方向键] 翻页`;
    content.push(center(theme.dim(pager), width));
  }
  content.push(center(theme.bold(theme.fg(C.gold, `总分：${screen.totalScore}`)), width));
  content.push("");

  // The actions stay at the foot of the block, outside the paged score table.
  // Both boxes share one inner width so the two descriptions line up too.
  const boxesIn = screen.list.items;
  const labelW = Math.max(0, ...boxesIn.map((it) => visibleWidth(` ${it.key ?? " "}  ${it.label}`)));
  const subW = Math.max(0, ...boxesIn.map((it) => visibleWidth(it.sub ?? "")));
  const innerW = Math.max(16, labelW + 2, (subW > 0 ? subW + 2 : 0));
  const boxW = innerW + 2;
  const btnGap = 4;
  const boxes = boxesIn.map((it) =>
    buttonBox(it.key, it.label, it.sub, screen.list.focusI === it.i, innerW, theme, accent),
  );
  const actionW = boxes.length * boxW + Math.max(0, boxes.length - 1) * btnGap;
  const actionLeft = Math.max(0, Math.floor((width - actionW) / 2));
  for (let r = 0; boxes.length > 0 && r < 4; r++) {
    const line = boxes.map((b) => b[r]!).join(" ".repeat(btnGap));
    content.push(" ".repeat(actionLeft) + line);
  }

  const top = Math.max(0, Math.floor((height - content.length) / 2));
  const out: string[] = [];
  for (let i = 0; i < top; i++) out.push("");
  out.push(...content);
  while (out.length < height) out.push("");
  return out.slice(0, height).map((l) => padClip(l, width));
}
