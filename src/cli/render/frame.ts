// renderFrame: (View, cols x rows, Theme) -> string[]. PURE and total: the
// result always has exactly `rows` lines, each exactly `cols` visible columns
// (padded/hard-clipped), printable ASCII and CJK text plus SGR codes. Snapshot- and
// invariant-tested in tests/cli/frame.test.ts.

import type { View } from "../state/view";
import type { Theme } from "./theme";
import { C } from "./theme";
import { padClip, center, rule } from "./widgets";
import { visibleWidth } from "../term/ansi";
import { tipHeight } from "./layout";
import { renderTooltip } from "./tooltip";
import { renderMenu } from "./menu";
import { renderMap } from "./map";
import { renderCombat } from "./combat";
import { renderNeow } from "./neow";
import { renderEvent } from "./event";
import { renderShop } from "./shop";
import { renderRest } from "./rest";
import { renderRewards } from "./rewards";
import { renderTreasure } from "./treasure";
import { renderGameOver } from "./gameOver";
import { renderOverlay } from "./overlays";

export interface FrameSize {
  cols: number;
  rows: number;
}

export const MIN_COLS = 80;
export const MIN_ROWS = 24;

function tooSmall(size: FrameSize): string[] {
  const { cols, rows } = size;
  const lines: string[] = new Array<string>(rows).fill("");
  const mid = Math.floor(rows / 2);
  const msg1 = "终端太小";
  const msg2 = `需要至少 ${MIN_COLS}x${MIN_ROWS}（当前 ${cols}x${rows}）`;
  if (mid - 1 >= 0) lines[mid - 1] = center(msg1, cols);
  if (mid + 1 < rows) lines[mid + 1] = center(msg2, cols);
  return lines.map((l) => padClip(l, cols));
}

/** Potion slots: full names separated by spaces when the header can afford
 *  them, else one character per slot (the potion's initial, or a dash when the
 *  slot is empty - the same "-" the key cell uses). */
function potionCell(h: NonNullable<View["header"]>, theme: Theme, full: boolean): string {
  return h.potions
    .map((p) => (p === null ? theme.dim("-") : theme.fg(C.good, full ? p.name : p.letter)))
    .join(full ? " " : "");
}

function headerLine(view: View, cols: number, theme: Theme): string {
  const h = view.header;
  if (!h) return ""; // the menu body carries its own banner
  const keys = `${h.keys.emerald ? "绿" : "-"}${h.keys.ruby ? "红" : "-"}${h.keys.sapphire ? "蓝" : "-"}`;
  const name = theme.fg(h.accent, h.name);
  const seed = theme.dim(h.seed);
  const elapsed = theme.dim(`用时 ${h.elapsed}`);
  // The header is one line. The timer is part of every run, so shed optional
  // context (seed, keys, ascension, potion detail) before dropping it. Keep
  // health, gold, progress, the hero and the clock even at 80 columns.
  const attempts: {
    potions: "full" | "short" | "none";
    ascension: boolean;
    keys: boolean;
    seed: boolean;
    deck: boolean;
    relic: boolean;
  }[] = [
    { potions: "full", ascension: true, keys: true, seed: true, deck: true, relic: true },
    { potions: "full", ascension: true, keys: true, seed: false, deck: true, relic: true },
    { potions: "full", ascension: true, keys: false, seed: false, deck: true, relic: true },
    { potions: "full", ascension: false, keys: false, seed: false, deck: true, relic: true },
    { potions: "short", ascension: false, keys: false, seed: false, deck: true, relic: true },
    { potions: "none", ascension: false, keys: false, seed: false, deck: true, relic: true },
    { potions: "none", ascension: false, keys: false, seed: false, deck: false, relic: true },
    { potions: "none", ascension: false, keys: false, seed: false, deck: false, relic: false },
  ];
  let fallback = "";
  for (const a of attempts) {
    const cells = [
      theme.fg(C.hp, `生命 ${h.hp}/${h.maxHp}`),
      theme.fg(C.gold, `金币 ${h.gold}`),
      `层${h.floor} 幕${h.act}`,
      elapsed,
    ];
    if (a.ascension) cells.push(`进阶${h.ascension}`);
    if (a.keys) cells.push(`钥:${keys}`);
    if (a.potions !== "none") cells.push(`药水 ${potionCell(h, theme, a.potions === "full")}`);
    if (a.deck) cells.push(`牌组 ${h.deckCount}`);
    if (a.relic) cells.push(`遗物 ${h.relicCount}`);
    cells.push(name);
    if (a.seed) cells.push(seed);
    const line = ` ${cells.join(" | ")}`;
    fallback = line;
    if (visibleWidth(line) <= cols) return line;
  }
  return fallback;
}

function screenLabel(view: View): string {
  const s = view.screen;
  switch (s.kind) {
    case "menu":
      return "主菜单";
    case "map":
      return `地图 - 第${s.act}幕`;
    case "combat":
      return `战斗 - 第${s.turn}回合`;
    default:
      return s.title;
  }
}

function renderBody(view: View, cols: number, bodyH: number, theme: Theme): string[] {
  // view.accent is the highlight color for focus/selection chrome: whichever
  // character is being played (or selected on the menu) tints the cursor
  const a = view.accent;
  if (view.overlay) return renderOverlay(view.overlay, cols, bodyH, theme, a);
  const s = view.screen;
  switch (s.kind) {
    case "menu":
      return renderMenu(s, cols, bodyH, theme);
    case "map":
      return renderMap(s, cols, bodyH, theme, a);
    case "combat":
      return renderCombat(s, view.targeting, cols, bodyH, theme, a);
    case "neow":
      return renderNeow(s, cols, bodyH, theme, a);
    case "event":
      return renderEvent(s, cols, bodyH, theme, a);
    case "shop":
      return renderShop(s, cols, bodyH, theme, a);
    case "rest":
      return renderRest(s, cols, bodyH, theme, a);
    case "rewards":
      return renderRewards(s, cols, bodyH, theme, a);
    case "treasure":
      return renderTreasure(s, cols, bodyH, theme, a);
    case "gameOver":
      return renderGameOver(s, cols, bodyH, theme, a);
  }
}

export function renderFrame(view: View, size: FrameSize, theme: Theme): string[] {
  const cols = Math.max(1, size.cols);
  const rows = Math.max(1, size.rows);
  if (cols < MIN_COLS || rows < MIN_ROWS) return tooSmall({ cols, rows });

  const lines: string[] = [];
  lines.push(headerLine(view, cols, theme));
  lines.push(theme.dim(rule(screenLabel(view), cols)));

  // the info panel is shared chrome at the bottom of the body: screens are
  // rendered into the remaining rows so their ladders absorb it automatically
  const bodyH = rows - 3;
  const tip = tipHeight(bodyH);
  const screenH = bodyH - tip;
  const body = renderBody(view, cols, screenH, theme);
  for (let i = 0; i < screenH; i++) lines.push(body[i] ?? "");
  // With an INFO panel the toast goes up there and the key hints keep the
  // bottom row. Without one (80x24) the bottom row is all there is, so the
  // toast still takes it.
  const toastInPanel = tip > 0 ? view.toast : null;
  if (tip > 0) lines.push(...renderTooltip(view.tooltip, cols, tip, theme, toastInPanel));

  const bottom =
    view.toast !== null && toastInPanel === null
      ? theme.inverse(padClip(` ${view.toast}`, cols))
      : theme.dim(padClip(view.hint, cols));
  lines.push(bottom);

  return lines.map((l) => padClip(l, cols));
}
