// Match and Keep: twelve fixed card slots, a cursor that walks the enabled
// slots and renumbers from its half of the board (1-0 on the first ten, 1-2
// on the last two), and one prompt under the board once two cards are face up.
// The prompt reserves its tallest card-box space in every phase so the board
// never jumps when the second card turns over.

import type { SimpleListScreen } from "../state/view";
import type { Theme } from "./theme";
import { C } from "./theme";
import { padClip, wrapPlain } from "./widgets";
import { clamp } from "./layout";
import {
  buttonBox,
  cardBox,
  tintFocus,
  type CardBoxData,
} from "./cardbox";
import { CARD_TYPE_ACCENTS } from "../text/runlogic";
import { TYPE_ZH } from "../text/compendium";

const BOARD_ROWS = 12;
const PROMPT_W = 22;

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

  const intro: string[] = [];
  for (const para of screen.intro) {
    if (para.length === 0) {
      intro.push("");
      continue;
    }
    for (const line of wrapPlain(para, Math.max(1, textW - 2))) intro.push(`  ${line}`);
  }

  const cardH = clamp(height - intro.length - BOARD_ROWS - 1, 3, 7);
  let spare = height - (intro.length + BOARD_ROWS + 1 + cardH);
  const topPad = Math.min(2, Math.max(0, spare));
  spare -= topPad;
  const introGap = spare >= 1 ? 1 : 0;

  const out: string[] = [];
  for (let i = 0; i < topPad; i++) out.push("");
  for (const line of intro) out.push(left + padClip(line, textW));
  if (introGap) out.push("");

  const promptI = mk.promptI;
  for (const it of screen.list.items) {
    if (it.i >= promptI) continue;
    out.push(
      slotLine(
        left,
        it.key,
        it.label,
        screen.list.focusI === it.i,
        it.enabled,
        theme,
        accent,
      ),
    );
  }

  // The prompt slot is always below the twelve rows. In the flip phase it is
  // blank; in claim/continue it holds the focused card or button.
  out.push("");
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
