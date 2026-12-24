// Match and Keep: twelve fixed card slots inside one outer frame, a cursor
// that walks the enabled slots and renumbers from its half of the board
// (1-0 on the first ten, 1-2 on the last two), and one prompt under the board
// once two cards are face up. The prompt reserves its tallest card-box space
// in every phase so the board never jumps when the second card turns over.

import type { SimpleListScreen } from "../state/view";
import type { Theme } from "./theme";
import { C } from "./theme";
import { padClip, wrapPlain } from "./widgets";
import { clamp } from "./layout";
import { visibleWidth } from "../term/ansi";
import {
  buttonBox,
  cardBox,
  tintFocus,
  type CardBoxData,
} from "./cardbox";
import { CARD_TYPE_ACCENTS } from "../text/runlogic";
import { TYPE_ZH } from "../text/compendium";

const BOARD_ROWS = 12;
// Fits the longest localized card name in a disabled, mismatched slot.
const BOARD_BORDER_W = 42;
const BOARD_INNER_W = BOARD_BORDER_W - 4;
const PROMPT_W = 22;
const MIN_CARD_H = 5;
const MAX_CARD_H = 7;

type MatchLayout = {
  intro: string[];
  cardH: number;
  topPad: number;
  introGap: number;
  promptGap: number;
};

function slotLine(
  prefix: string,
  key: string | null,
  label: string,
  focused: boolean,
  enabled: boolean,
  theme: Theme,
  accent: string,
): string {
  const keyPart = `[${key ?? "."}]`;
  if (focused) {
    if (enabled) return prefix + theme.bold(theme.fg(accent, `> ${keyPart} ${label}`));
    // The card just turned face up is disabled but still owns the cursor, so
    // keep the cursor and its key bright while the card text dims.
    return prefix + theme.bold(theme.fg(accent, `> ${keyPart}`)) + " " + theme.dim(label);
  }
  if (!enabled) return prefix + theme.dim(`  ${keyPart} ${label}`);
  return prefix + `  ${theme.bold(theme.fg(C.text, keyPart))} ${label}`;
}

function introLines(
  screen: SimpleListScreen,
  textW: number,
  joinLastTwo: boolean,
): string[] {
  const lines: string[] = [];
  for (const para of screen.intro) {
    if (para.length === 0) {
      lines.push("");
      continue;
    }
    for (const line of wrapPlain(para, Math.max(1, textW - 2))) lines.push(line);
  }
  if (joinLastTwo && lines.length >= 2) {
    const prev = lines[lines.length - 2]!;
    const last = lines[lines.length - 1]!;
    if (
      prev.length > 0 &&
      last.length > 0 &&
      visibleWidth(`${prev}  ${last}`) <= Math.max(1, textW - 2)
    ) {
      lines.splice(lines.length - 2, 2, `${prev}  ${last}`);
    }
  }
  return lines.map((line) => (line.length === 0 ? "" : `  ${line}`));
}

function layoutFor(
  screen: SimpleListScreen,
  textW: number,
  height: number,
  joinLastTwo: boolean,
): MatchLayout {
  const intro = introLines(screen, textW, joinLastTwo);
  const boardBlock = BOARD_ROWS + 2;
  const withPromptGap = height - intro.length - boardBlock - 1;
  const promptGap = withPromptGap >= MIN_CARD_H ? 1 : 0;
  const cardH = clamp(
    promptGap ? withPromptGap : height - intro.length - boardBlock,
    3,
    MAX_CARD_H,
  );
  let spare = height - (intro.length + boardBlock + promptGap + cardH);
  const topPad = Math.min(2, Math.max(0, spare));
  spare -= topPad;
  const introGap = spare >= 1 ? 1 : 0;
  return { intro, cardH, topPad, introGap, promptGap };
}

export function renderMatchKeep(
  screen: SimpleListScreen,
  width: number,
  height: number,
  theme: Theme,
  accent: string = C.current,
): string[] {
  const mk = screen.matchKeep!;
  const textW = Math.max(1, Math.min(width - 4, 76));
  const leftPad = Math.max(0, Math.floor((width - textW) / 2));
  const left = " ".repeat(leftPad);

  let layout = layoutFor(screen, textW, height, false);
  if (layout.cardH < MIN_CARD_H) {
    const compact = layoutFor(screen, textW, height, true);
    if (compact.cardH > layout.cardH) layout = compact;
  }
  const { intro, cardH, topPad, introGap, promptGap } = layout;

  const out: string[] = [];
  for (let i = 0; i < topPad; i++) out.push("");
  for (const line of intro) out.push(left + padClip(line, textW));
  if (introGap) out.push("");

  const promptI = mk.promptI;
  const boardLeft =
    left + " ".repeat(Math.max(0, Math.floor((textW - BOARD_BORDER_W) / 2)));
  const border = "+" + "-".repeat(BOARD_BORDER_W - 2) + "+";
  out.push(boardLeft + border);
  for (const it of screen.list.items) {
    if (it.i >= promptI) continue;
    const row = slotLine(
      "",
      it.key,
      it.label,
      screen.list.focusI === it.i,
      it.enabled,
      theme,
      accent,
    );
    out.push(boardLeft + "| " + padClip(row, BOARD_INNER_W) + " |");
  }
  out.push(boardLeft + border);

  // The prompt slot is always below the twelve rows. In the flip phase it is
  // blank; in claim/continue it holds the focused card or button.
  if (promptGap) out.push("");
  const promptLeft = " ".repeat(leftPad + Math.max(0, Math.floor((textW - PROMPT_W) / 2)));
  if (mk.phase === "claim" && mk.reward) {
    const r = mk.reward;
    const card: CardBoxData = {
      key: "1",
      cost: r.cost,
      name: r.name,
      color: CARD_TYPE_ACCENTS[r.type] ?? null,
      type: TYPE_ZH[r.type] ?? "",
      targeted: false,
      rules: r.rules,
      dim: false,
      note: null,
    };
    const box = tintFocus(cardBox(card, PROMPT_W, cardH, theme), theme, accent);
    for (const line of box) out.push(promptLeft + line);
  } else if (mk.phase === "continue" || mk.phase === "claim") {
    const label = mk.phase === "claim" ? "领取卡牌" : "继续";
    const box = tintFocus(
      buttonBox({ key: "1", label, subs: [], enabled: true, note: null }, PROMPT_W, 3, theme),
      theme,
      accent,
    );
    for (const line of box) out.push(promptLeft + line);
  }

  return out.slice(0, height).map((l) => padClip(l, width));
}
