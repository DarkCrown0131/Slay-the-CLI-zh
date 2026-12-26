// buildView: GameState + UiState -> render-ready View. This is the ONLY layer
// that consults the ContentBundle (names, rules text, intents, event screens,
// legality). Renderers and the keymap consume the View exclusively, which
// keeps them pure, snapshot-testable, and ignorant of game internals.

import type { GameState, Command } from "../../engine/game";
import type { RoomState, RewardEntry } from "../../engine/run/runState";
import type { CardInstance, CombatState } from "../../engine/combat/combatState";
import type { CardDef, ContentBundle } from "../../engine/content/defs";
import { cardTargetsEnemy } from "../../engine/content/defs";
import type { PendingChoice } from "../../engine/core/actions";
import { getIntents, type IntentInfo, type IntentPower } from "../../engine/combat/intents";
import { peekRelicFromPool } from "../../engine/run/rewards";
import { getCardPreviews, previewCardAt, type CardPreview } from "../../engine/combat/preview";
import { effectiveCost } from "../../engine/combat/interpreter";
import { scoreRun } from "../../engine/run/scoring";
import {
  titleCase,
  isCharacterId,
  moveName,
  cardName,
  relicName,
  potionName,
  eventTitle,
  masterCardCost,
  costText,
  canSmithMaster,
  smithableDeckIndices,
  neowBonusText,
  neowDrawbackText,
  legalMapPicks,
  mapGlyph,
  stanceColor,
  restHealPreview,
  canRecall,
  rewardLabel,
  rewardBlocked,
  rewardAdvisory,
  rewardRows,
  chestTitle,
  describeChoiceReason,
  characterSummary,
  CHARACTER_IDS,
  CHARACTER_COLORS,
  ascensionLabel,
  buildEventView,
  playerFocus,
  orbDisplayValue,
  orbName,
  powerName,
  monsterName,
  stanceName,
  characterName,
  gameOverTitle,
  gameOverSubtitle,
  seedLabel,
} from "../text/runlogic";
import { cardRulesText, cardGlossary } from "../text/cardtext";
import { relicText, relicLines, relicGlossary } from "../text/relictext";
import { potionText, potionLines, potionGlossary } from "../text/potiontext";
import { powerText, powerRawText } from "../text/powertext";
import { glossary, type Keyword } from "../text/keywords";
import { CARD_TYPE_ACCENTS } from "../text/runlogic";
import type { EventMatchKeepView } from "../text/runlogic";
import { zhEventText } from "../text/zh-event";
import { toAscii } from "../text/ascii";
import { formatPlayTime, scorePointsText, scoreRowLabel } from "../text/scoring";
import { COMPENDIUM_CATEGORIES, RARITY_ZH, TYPE_ZH, compendiumCategory, compendiumEntries } from "../text/compendium";
import type { CompendiumCategoryId } from "../text/compendium";
import type { UiState, Overlay, PileName, InspectSource, PowerActor } from "./uiState";
import { currentEraStart, menuCompendiumIdx } from "./uiState";
import { cmd, ui as uiAct, type KeyAction } from "../input/actions";

// --- view types ----------------------------------------------------------------

export type ViewMode =
  | "menu"
  | "textInput"
  | "overlay"
  | "choice"
  | "targeting"
  | "neow"
  | "map"
  | "combat"
  | "rewards"
  | "shop"
  | "rest"
  | "treasure"
  | "event"
  | "gameOver";

export interface HeaderView {
  name: string;
  accent: string;
  hp: number;
  maxHp: number;
  gold: number;
  floor: number;
  act: number;
  ascension: number;
  keys: { emerald: boolean; ruby: boolean; sapphire: boolean };
  /** one entry per potion slot, in slot order; null = empty */
  potions: ({ name: string; letter: string } | null)[];
  deckCount: number;
  relicCount: number;
  seed: string;
  /** hh:mm:ss elapsed while the run has been active */
  elapsed: string;
}

export interface ListItemView {
  /** hotkey shown/used for this page ("1".."9","0"); null = not selectable */
  key: string | null;
  /** absolute index in the full list (pagination-independent) */
  i: number;
  label: string;
  sub: string | null;
  enabled: boolean;
  note: string | null;
  action: KeyAction | null;
}

export interface ListView {
  items: ListItemView[]; // current page only
  page: number;
  pages: number;
  total: number;
  /** absolute index (i) of the focus-cursor item, or null (no cursor) */
  focusI: number | null;
}

export interface MenuView {
  kind: "menu";
  seed: string;
  seedEdit: string | null;
  ascension: number;
  ascensionLabel: string;
  characters: { key: string; id: string; name: string; maxHp: number; relic: string; selected: boolean }[];
  continueDesc: string | null;
  /** one-line "a newer version exists" notice, or null when current */
  updateNotice: string | null;
  /** resolved focus index of the SETTINGS row (it moves with CONTINUE), so the
   *  keymap and the renderer never recompute the ordinals themselves */
  settingsIdx: number;
  /** resolved focus index of the COMPENDIUM row */
  compendiumIdx: number;
  /** focus cursor: 0-3 heroes, 4 NEW RUN, then COMPENDIUM and SETTINGS (with
   *  CONTINUE between them when there is a save); null = no cursor */
  focusIdx: number | null;
}

export interface MapNodeView {
  x: number;
  glyph: string;
  burning: boolean;
  current: boolean;
  pickKey: string | null;
  edges: number[];
}

export interface MapView {
  kind: "map";
  act: number;
  /** global run floor (the header shows it too; the legend gauge uses it) */
  floor: number;
  bossName: string;
  bossReachable: boolean;
  bossPickKey: string | null;
  hasBossDoor: boolean;
  /** rows[y][x]; y=0 is the bottom of the act */
  nodeRows: (MapNodeView | null)[][];
  maxY: number;
  position: [number, number] | null;
  picks: { x: number; y: number; key: string; glyph: string; burning: boolean }[];
  scroll: number;
  keysOwned: string;
  deckCount: number;
  relicCount: number;
  seed: string;
  /** picks[] index under the selection cursor, or null */
  focusPick: number | null;
}

export interface PowerChipView {
  name: string;
  amount: number;
  kind: "buff" | "debuff";
}

/** One spelled-out piece of an intent: "v Weak 2", "^ Str +3", "+2 Burn". */
export interface IntentPartView {
  text: string;
  kind: "attack" | "block" | "buff" | "debuff" | "cards" | "other";
}

export interface IntentView {
  /** raw MonsterMoveDef intent category */
  kind: string;
  damage: number | null;
  hits: number;
  block: number;
  /** damage x hits, when it hits more than once (null otherwise) */
  total: number | null;
  /** e.g. "/! 11 x2", "/! 9 [+5]", "[+5]", "^^", "vv", "zz", "**", "<<", "()", "??" */
  glyph: string;
  /** coloring bucket for renderers */
  color: "attack" | "block" | "buff" | "debuff" | "other";
  /** what the move does besides its glyph: the buff, the debuff, the statuses */
  parts: IntentPartView[];
  /** the preview knows what the move does FIRST but not all of it */
  partial: boolean;
}

export interface EnemyPanelView {
  key: string | null; // targeting number for alive enemies
  /** the engine's monster slot. GAP padding draws no panel, so this is not
   *  always the panel's own index: commands must target by slot */
  slot: number;
  /** monster id, for the ASCII portrait and its tint */
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  intent: IntentView | null;
  move: string | null;
  powers: PowerChipView[];
  gone: "dead" | "escaped" | null;
}

export interface OrbView {
  id: string;
  /** one-letter tag inside the chip: L/F/D/P; "-" when empty */
  letter: string;
  name: string;
  value: number | null;
  empty: boolean;
}

export interface CombatView {
  kind: "combat";
  turn: number;
  enemies: EnemyPanelView[];
  you: {
    /** character id, for the ASCII portrait in the player panel */
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    block: number;
    energy: number;
    energyMax: number;
    stance: string | null;
    stanceColor: string | null;
    mantra: number | null;
    powers: PowerChipView[];
    orbs: OrbView[] | null;
  };
  hand: {
    key: string | null;
    name: string;
    cost: string;
    /** card type: keys CARD_TYPE_ACCENTS and the A/S/P letter */
    type: string;
    rarity: string;
    targeted: boolean;
    playable: boolean;
    /** full rules text, split into lines */
    rules: string[];
    /** what the card would really do right now ("5 伤", "6 格"), with the
     *  tone saying whether powers pushed it up or down. null = nothing to show */
    preview: { text: string; tone: "up" | "down" | "flat" } | null;
  }[];
  /** the two numbers that decide a turn, for the readout above your panel.
   *  incoming is null under Runic Dome, which hides what the enemies intend */
  threat: { incoming: number | null; block: number };
  piles: { draw: number; discard: number; exhaust: number };
  relics: { name: string; abbrev: string; counter: number }[];
  potions: ({ name: string; letter: string } | null)[];
  log: string[];
  /** hand index holding the hover focus (render highlight), or null */
  focusHand: number | null;
  /** enemies[] index holding the hover focus, or null */
  focusEnemy: number | null;
  /** potion slot holding the hover focus, or null: Enter uses that potion */
  focusPotionSlot: number | null;
}

export interface SimpleListScreen {
  kind: "neow" | "rest" | "treasure" | "event";
  title: string;
  /** body lines above the list (event summary, chest text...) */
  intro: string[];
  list: ListView;
  /** Match and Keep's fixed 12-slot board and the claim / continue prompt */
  matchKeep?: EventMatchKeepView;
}

export interface ShopCardView {
  /** absolute list index (hotkeys mirror list.items) */
  i: number;
  name: string;
  cost: string;
  /** card type, keying CARD_TYPE_ACCENTS */
  cardType: string;
  rules: string[];
  price: number;
  sold: boolean;
  affordable: boolean;
}

export interface ShopRowView {
  i: number;
  name: string;
  /** relic tier or potion rarity */
  tier: string;
  price: number;
  sold: boolean;
  affordable: boolean;
  /** corpus effect text */
  text: string;
}

export interface ShopView {
  kind: "shop";
  title: string;
  gold: number;
  cards: ShopCardView[];
  relics: ShopRowView[];
  potions: ShopRowView[];
  removal: { i: number; price: number; used: boolean; affordable: boolean };
  leave: { i: number };
  list: ListView;
}

export type RewardRowView =
  | {
      type: "single";
      i: number;
      icon: string;
      label: string;
      /** corpus effect text for a relic/potion reward (null for gold/keys) */
      text: string | null;
      enabled: boolean;
      note: string | null;
    }
  | {
      type: "group";
      kind: "card" | "bossRelic";
      title: string;
      items: { i: number; name: string; cost: string; cardType: string; rules: string[]; enabled: boolean; note: string | null }[];
    };

export interface RewardsView {
  kind: "rewards";
  title: string;
  rows: RewardRowView[];
  /** absolute list index of the Continue action */
  continueI: number;
  list: ListView;
}

export interface GameOverView {
  kind: "gameOver";
  /** VICTORY / DEFEAT / THE HEART FALLS */
  title: string;
  victory: boolean;
  subtitle: string;
  /** hero + ascension / floor + act / seed */
  stats: string[];
  elapsed: string;
  /** Achieved official score rows, in the original settlement order. */
  scoreRows: { label: string; points: number; pointsText: string }[];
  scorePage: number;
  scorePages: number;
  totalScore: number;
  list: ListView;
}

export type ScreenView = MenuView | MapView | CombatView | SimpleListScreen | ShopView | RewardsView | GameOverView;

export type OverlayView =
  | {
      kind: "choice";
      title: string;
      constraint: string;
      list: ListView;
      selected: number[];
      min: number;
      max: number;
      canCancel: boolean;
      single: boolean;
    }
  | {
      kind: "list";
      id: "deck" | "relics" | "pile" | "potions" | "settings" | "powers" | "powerList";
      title: string;
      list: ListView;
    }
  | { kind: "potionMenu"; slot: number; name: string; targeted: boolean; text: string | null; blocked: string | null }
  /** one status effect read against the live combat state: the rule text with
   *  this stack count filled in, plus any relic that changes its numbers */
  | {
      kind: "powerDetail";
      name: string;
      color: string;
      /** "减益 - 3 层" (or "已消失" when the effect is no longer on the actor) */
      type: string;
      rules: string[];
      keywords: Keyword[];
    }
  | {
      kind: "inspect";
      /** which collection is being paged through */
      source: InspectSource;
      chip: "卡牌" | "遗物" | "药水";
      name: string;
      /** printed energy cost; null for relics and potions (no cost corner) */
      cost: string | null;
      /** hex accent for the name */
      color: string;
      /** "Attack - basic" / "Relic - boss" / "Potion - rare" */
      type: string;
      targeted: boolean;
      rules: string[];
      /** short definitions for the keywords the rules text names */
      keywords: Keyword[];
      /** the card's OTHER printed state, drawn dim beside the current one so
       *  an upgrade can be read before it is paid for. `side` is where it
       *  goes: "right" = the alt is the upgrade, "left" = the alt is the base
       *  card and the current one is already upgraded. null for relics,
       *  potions, and cards that cannot be upgraded at all. */
      alt: { name: string; cost: string | null; rules: string[]; keywords: Keyword[]; side: "left" | "right" } | null;
      /** what Enter does here: the thing's own list action (take the reward,
       *  buy the shop item, open the potion menu). A card in hand is the one
       *  exception - playing it needs the keymap's energy/targeting ladder. */
      enter: KeyAction | null;
      index: number;
      count: number;
    }
  /** one compendium entry, read outside a run: base rules only, no relics
   *  held and no live discounts. `alt` is the upgraded card beside the base. */
  | {
      kind: "compendiumDetail";
      name: string;
      cost: string | null;
      color: string;
      type: string;
      targeted: boolean;
      rules: string[];
      keywords: Keyword[];
      alt: { name: string; cost: string | null; rules: string[]; keywords: Keyword[] } | null;
      /** adjacent entries in the same category, wrapping at both ends;
       *  null when the category has only one entry */
      prev: KeyAction | null;
      next: KeyAction | null;
    }
  | { kind: "log"; title: string; lines: string[]; currentFrom: number }
  /** the act map, read-only: check the road ahead from a shop or a campfire */
  | { kind: "map"; map: MapView }
  | { kind: "confirmQuit" };

export interface TargetingView {
  prompt: string;
  /** damage: what the card would deal to THAT target (Vulnerable lives on the
   *  target, so this is the number you are choosing between) */
  targets: { key: string; name: string; damage: number | null; action: KeyAction }[];
  /** auto-focused candidate target (always set while targeting) */
  focusIdx: number;
}

/** Bottom info-panel content for whatever holds the hover/selection focus. */
export interface TooltipView {
  /** kind chip: CARD / RELIC / POTION / ENEMY / NODE / CHOICE / HERO ... */
  chip: string;
  /** hex accent for the chip */
  color: string;
  name: string;
  meta: string;
  lines: string[];
}

export interface View {
  mode: ViewMode;
  /** highlight color for focus/selection chrome: the current character's
   *  accent (the selected hero on the menu), so the cursor always wears the
   *  color of whoever is being played. */
  accent: string;
  header: HeaderView | null;
  screen: ScreenView;
  overlay: OverlayView | null;
  targeting: TargetingView | null;
  toast: string | null;
  log: string[];
  hint: string;
  /** info panel for the focused thing (null = default browse hint) */
  tooltip: TooltipView | null;
  /** what [i] would open right now (null = nothing here to inspect). The
   *  view resolves this so the keymap never has to index items itself. */
  inspect: { source: InspectSource; index: number } | null;
  /** how many focusables the current mode exposes (for Tab/arrow cycling) */
  focusCount: number;
  /** resolved focus index within the current mode's focusables */
  focusIdx: number | null;
  /** hjkl are movement keys right now: the keymap translates them to arrows
   *  before dispatch, and the hint bar prints whichever keys that leaves. */
  vimKeys: boolean;
}

// --- small helpers --------------------------------------------------------------

export function keyFor(k: number): string | null {
  if (k < 0 || k > 9) return null;
  return k === 9 ? "0" : String(k + 1);
}

interface RawItem {
  label: string;
  sub?: string | null;
  enabled?: boolean;
  note?: string | null;
  action?: KeyAction | null;
}

export const LIST_PAGE_SIZE = 10;
/** Six two-column rows fit comfortably even in the 80x24 settlement view. */
export const GAME_OVER_SCORE_PAGE_ITEMS = 12;

/** Slice a full item list to one page. When a focus cursor is given, the
 *  page auto-follows it (arrow selection scrolls through page boundaries). */
function makeList(all: RawItem[], page: number, focusI: number | null = null): ListView {
  const pages = Math.max(1, Math.ceil(all.length / LIST_PAGE_SIZE));
  const fI = focusI !== null && all.length > 0 ? Math.max(0, Math.min(focusI, all.length - 1)) : null;
  const p = fI !== null ? Math.floor(fI / LIST_PAGE_SIZE) : Math.max(0, Math.min(page, pages - 1));
  const items = all.slice(p * LIST_PAGE_SIZE, p * LIST_PAGE_SIZE + LIST_PAGE_SIZE).map((it, k) => ({
    key: keyFor(k),
    i: p * LIST_PAGE_SIZE + k,
    label: toAscii(it.label),
    sub: it.sub != null ? toAscii(it.sub) : null,
    enabled: it.enabled ?? true,
    note: it.note != null ? toAscii(it.note) : null,
    action: it.action ?? null,
  }));
  return { items, page: p, pages, total: all.length, focusI: fI };
}

function liveInstCost(g: GameState, bundle: ContentBundle, card: CardInstance): number {
  if (card.cost < 0) return card.cost;
  return g.combat ? effectiveCost({ bundle, run: g.run, combat: g.combat }, card) : card.costForTurn;
}

/** ASCII printed cost for a live card instance. */
function instCostLabel(card: CardInstance, cost: number = card.costForTurn): string {
  if (card.cost === -1) return "X";
  if (card.cost === -2) return "-";
  return String(cost);
}

function masterCostLabel(cost: number): string {
  return costText(cost);
}

function prettyMove(monsterId: string, moveId: string): string {
  const stripped = moveId.startsWith(`${monsterId}_`) ? moveId.slice(monsterId.length + 1) : moveId;
  return moveName(stripped);
}

const INTENT_GLYPHS: Record<string, string> = {
  buff: "^^",
  debuff: "v",
  strongDebuff: "vv",
  sleep: "zz",
  stun: "**",
  escape: "<<",
  magic: "()",
  unknown: "??",
  defend: "[+?]",
  defendBuff: "[+?]^",
  defendDebuff: "[+?]v",
  attackBuff: "/! ?",
  attackDebuff: "/! ?",
  attackDefend: "/! ?",
  attack: "/! ?",
};

/** Shortened power names, so an intent chip fits a narrow panel. */
const SHORT_POWER: Record<string, string> = {
  STRENGTH: "力量",
  DEXTERITY: "敏捷",
  VULNERABLE: "易伤",
  ARTIFACT: "神器",
  PLATED_ARMOR: "覆甲",
  DRAW_REDUCTION: "抽牌",
  METALLICIZE: "金属化",
  REGENERATE: "恢复",
  THORNS: "荆棘",
  RITUAL: "仪式",
  CURL_UP: "蜷缩",
  ANGRY: "愤怒",
};

function shortPowerName(bundle: ContentBundle, id: string): string {
  return SHORT_POWER[id] ?? powerName(bundle, id);
}

/** Signed amount, so a drained stat reads as the loss it is. */
function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/**
 * The chips that spell out an intent beyond its glyph: what the buff is, which
 * debuff is coming, how many statuses land in your deck. Ordered by how much
 * they change your turn.
 */
function intentParts(bundle: ContentBundle, info: IntentInfo): IntentPartView[] {
  const parts: IntentPartView[] = [];
  for (const p of info.powers) {
    const name = shortPowerName(bundle, p.powerId);
    if (p.target === "you") {
      // a debuff applied reads as its size; something taken away reads as a
      // minus, whether that is a drained stat or cards off your draw
      const drain = p.amount < 0 || p.powerId === "DRAW_REDUCTION";
      parts.push({ text: `v ${name} ${drain ? `-${Math.abs(p.amount)}` : p.amount}`, kind: "debuff" });
    } else if (p.target === "self") {
      parts.push({ text: `^ ${name} ${signed(p.amount)}`, kind: "buff" });
    } else {
      parts.push({ text: `^ ally ${name} ${signed(p.amount)}`, kind: "buff" });
    }
  }
  for (const c of info.cards) {
    const name = toAscii(cardName(bundle, c.defId));
    parts.push({ text: `+${c.n} ${name}`, kind: "cards" });
  }
  if (info.hpLoss > 0) parts.push({ text: `-${info.hpLoss} 生命`, kind: "debuff" });
  if (info.allyBlock > 0) parts.push({ text: `友方 [+${info.allyBlock}]`, kind: "block" });
  if (info.heal > 0) parts.push({ text: `回复 ${info.heal}`, kind: "buff" });
  if (info.summons.length > 0) {
    const names = info.summons.map((id) => toAscii(monsterName(bundle, id)));
    parts.push({ text: `召唤 ${names.join("、")}`, kind: "other" });
  }
  return parts;
}

/** StS-style intent mark: `/! 11 x2` attack, `[+5]` defend, `^^` buff... */
function buildIntentView(bundle: ContentBundle, info: IntentInfo | null): IntentView | null {
  if (!info) return null;
  const parts = intentParts(bundle, info);
  let glyph: string;
  let color: IntentView["color"];
  if (info.damage !== null) {
    glyph = `/! ${info.damage}${info.hits > 1 ? ` x${info.hits}` : ""}${info.block > 0 ? ` [+${info.block}]` : ""}`;
    color = "attack";
  } else if (info.block > 0) {
    glyph = `[+${info.block}]`;
    color = "block";
  } else if (parts.length > 0) {
    // A move with nothing to hit or block for says what it does instead of
    // wearing a category mark: "v Weak 2" beats "v" followed by "v Weak 2".
    const lead = parts.shift()!;
    glyph = lead.text;
    color = lead.kind === "buff" ? "buff" : lead.kind === "block" ? "block" : lead.kind === "other" ? "other" : "debuff";
  } else {
    glyph = INTENT_GLYPHS[info.kind] ?? "??";
    color = info.kind.startsWith("defend") ? "block" : "other";
  }
  return {
    kind: info.kind,
    damage: info.damage,
    hits: info.hits,
    block: info.block,
    // the number that actually matters when a move hits several times
    total: info.damage !== null && info.hits > 1 ? info.damage * info.hits : null,
    glyph,
    color,
    parts,
    partial: info.partial,
  };
}

/**
 * The card's real numbers as one short line ("5 伤", "5 伤 x2", "6 格",
 * "5 伤 / 6 格"), with the tone set by comparing against the printed value:
 * up when a power raised it, down when Weak or Frail cut it.
 */
function handPreview(
  def: CardDef | undefined,
  upgrades: number,
  pv: CardPreview | null,
): { text: string; tone: "up" | "down" | "flat" } | null {
  if (!pv) return null;
  const printed = (k: "damage" | "block"): number | undefined =>
    upgrades > 0 && def?.upgradeValues[k] !== undefined ? def.upgradeValues[k] : def?.values[k];
  const parts: string[] = [];
  let tone: "up" | "down" | "flat" = "flat";
  const compare = (got: number, base: number | undefined): void => {
    if (base === undefined || tone !== "flat") return;
    tone = got > base ? "up" : got < base ? "down" : "flat";
  };
  if (pv.damage !== null) {
    parts.push(`${pv.damage} 伤${pv.hits > 1 ? ` x${pv.hits}` : ""}`);
    compare(pv.damage, printed("damage"));
  }
  if (pv.block > 0) {
    parts.push(`${pv.block} 格`);
    compare(pv.block, printed("block"));
  }
  if (parts.length === 0) return null;
  return { text: parts.join(" / "), tone };
}

/** The enemy the hover cursor points at, if it points at one. The combat
 *  focus order is hand -> living enemies -> relics -> potions (see below). */
function cursorEnemyIdx(c: CombatState, handCount: number, screenFocus: number | null): number | null {
  if (screenFocus === null) return null;
  const alive: number[] = [];
  c.monsters.forEach((m, idx) => {
    if (!m.isDead && !m.isEscaped) alive.push(idx);
  });
  const k = screenFocus - handCount;
  return k >= 0 && k < alive.length ? (alive[k] ?? null) : null;
}

/** Total damage aimed at you this turn, over every living attacker. */
function incomingDamage(intents: (IntentInfo | null)[], monsters: { isDead: boolean; isEscaped: boolean }[]): number {
  let total = 0;
  intents.forEach((info, idx) => {
    const m = monsters[idx];
    if (!info || !m || m.isDead || m.isEscaped || info.damage === null) return;
    total += info.damage * Math.max(1, info.hits);
  });
  return total;
}

const ORB_LETTERS: Record<string, string> = {
  LIGHTNING: "L",
  FROST: "F",
  DARK: "D",
  PLASMA: "P",
};

function powerChips(bundle: ContentBundle, powers: { id: string; amount: number }[]): PowerChipView[] {
  // hidden powers are engine bookkeeping (Channel Tally, Claw Buff...): showing
  // them would also push real debuffs out of the row's chip budget
  return powers
    .filter((p) => bundle.powers.get(p.id)?.hidden !== true)
    .map((p) => ({
      name: toAscii(powerName(bundle, p.id)),
      amount: p.amount,
      kind: bundle.powers.get(p.id)?.kind ?? "buff",
    }));
}

/** Tag for the relic strip: the whole name, so a Chinese name is not blanked. */
function relicAbbrev(name: string): string {
  return name;
}

/** Mirror of the engine's playability gate (web UI's isPlayable). */
function isPlayable(
  bundle: ContentBundle,
  card: CardInstance,
  energy: number,
  relics: { defId: string }[],
  cost: number = card.costForTurn,
): boolean {
  if (card.cost === -2) {
    // Blue Candle / Medical Kit lift the unplayable gate, at no energy cost.
    const type = bundle.cards.get(card.defId)?.type;
    if (type === "curse" && relics.some((r) => r.defId === "BLUE_CANDLE")) return true;
    if (type === "status" && relics.some((r) => r.defId === "MEDICAL_KIT")) return true;
    return false;
  }
  if (card.cost === -1) return true;
  if (card.freeToPlayOnce) return true;
  return energy >= cost;
}

function firstRulesLine(defId: string, upgrades: number): string {
  const t = cardRulesText(defId, upgrades);
  const line = t.split("\n").find((l) => l.trim().length > 0) ?? "";
  return line;
}

// --- header ---------------------------------------------------------------------

/** Potion slot label shared by the header cell and the combat strip. */
function potionSlotView(bundle: ContentBundle, id: string): { name: string; letter: string } {
  const name = potionName(bundle, id);
  return { name: toAscii(name), letter: name.slice(0, 1).toUpperCase() };
}

function buildHeader(g: GameState, bundle: ContentBundle): HeaderView {
  const run = g.run;
  return {
    name: characterName(bundle, run.character),
    accent: CHARACTER_COLORS[run.character] ?? "#54689a",
    hp: run.hp,
    maxHp: run.maxHp,
    gold: run.gold,
    floor: run.floor,
    act: run.act,
    ascension: run.ascension,
    keys: { ...run.keys },
    potions: run.potions.map((id) => (id === null ? null : potionSlotView(bundle, id))),
    deckCount: run.deck.length,
    relicCount: run.relics.length,
    seed: seedLabel(g),
    elapsed: formatPlayTime(run.score?.playTimeMs ?? 0),
  };
}

// --- per-screen view builders ------------------------------------------------------

/** Menu focusables: 4 heroes, NEW RUN, COMPENDIUM, CONTINUE (when present),
 *  SETTINGS. */
export function menuFocusCount(hasContinue: boolean): number {
  return 7 + (hasContinue ? 1 : 0);
}

/** Where the SETTINGS row sits. It goes last so the hero and NEW RUN ordinals
 *  never move. COMPENDIUM sits right before it, and CONTINUE keeps index 5
 *  whenever it is there. */
export function menuSettingsIdx(hasContinue: boolean): number {
  return hasContinue ? 7 : 6;
}

/** The update line, in the game's voice. null when current or unknown. */
function updateNoticeText(update: { behind: number } | null): string | null {
  if (update === null || update.behind <= 0) return null;
  const n = update.behind;
  return `尖塔已更新: 领先 ${n} 个提交。运行 slay --update`;
}

function buildMenu(ui: UiState, bundle: ContentBundle, focusI: number | null): MenuView {
  const continueDesc = ui.menuSave ? toAscii(ui.menuSave.desc) : null;
  const count = menuFocusCount(continueDesc !== null);
  return {
    kind: "menu",
    seed: ui.seed,
    seedEdit: ui.seedEdit ? ui.seedEdit.value : null,
    ascension: ui.ascension,
    ascensionLabel: ascensionLabel(ui.ascension),
    characters: CHARACTER_IDS.map((id, i) => {
      const s = characterSummary(bundle, id);
      return { key: String(i + 1), id, name: s.name, maxHp: s.maxHp, relic: toAscii(s.relic), selected: ui.character === id };
    }),
    continueDesc,
    updateNotice: updateNoticeText(ui.update),
    settingsIdx: menuSettingsIdx(continueDesc !== null),
    compendiumIdx: menuCompendiumIdx(continueDesc !== null),
    focusIdx: focusI !== null ? Math.min(focusI, count - 1) : null,
  };
}

function buildNeow(room: Extract<RoomState, { kind: "neow" }>, page: number, focusI: number | null): SimpleListScreen {
  const items: RawItem[] = room.options.map((opt, i) => ({
    label: neowBonusText(opt.bonus),
    sub: opt.drawback !== "NONE" ? `! ${neowDrawbackText(opt.drawback)}` : null,
    action: cmd({ cmd: "neowPick", i }),
  }));
  return {
    kind: "neow",
    title: "涅奥的祝福 - 选择一项",
    intro: [],
    list: makeList(items, page, focusI),
  };
}

function buildMap(g: GameState, ui: UiState, bundle: ContentBundle): MapView {
  const map = g.run.map;
  const picksRaw = legalMapPicks(g.run);
  const pos = g.run.position;
  const act4 = map?.act === 4;
  const bossName = map ? monsterName(bundle, map.bossId) : "?";
  const picks = picksRaw.map((p, i) => {
    const node = map?.rows[p.y]?.[p.x];
    return { x: p.x, y: p.y, key: keyFor(i) ?? "?", glyph: node ? mapGlyph(node.kind) : "B", burning: node?.burningElite === true };
  });
  const pickAt = new Map(picks.map((p) => [`${p.x},${p.y}`, p.key]));
  const bossPick = picks.find((p) => p.y >= (map?.rows.length ?? 15));

  const nodeRows: (MapNodeView | null)[][] = [];
  let maxY = 0;
  if (map) {
    map.rows.forEach((row, y) => {
      const outRow: (MapNodeView | null)[] = row.map((node) => {
        if (!node) return null;
        maxY = Math.max(maxY, y);
        return {
          x: node.x,
          glyph: mapGlyph(node.kind),
          burning: node.burningElite,
          current: pos !== null && pos[0] === node.x && pos[1] === y,
          pickKey: pickAt.get(`${node.x},${y}`) ?? null,
          edges: [...node.edges],
        };
      });
      nodeRows.push(outRow);
    });
  }
  const keysOwned = `${g.run.keys.emerald ? "绿" : "-"}${g.run.keys.ruby ? "红" : "-"}${g.run.keys.sapphire ? "蓝" : "-"}`;
  const rawFocus = ui.focus && ui.focus.scope === "map" ? ui.focus.idx : null;
  return {
    kind: "map",
    act: g.run.act,
    floor: g.run.floor,
    bossName: toAscii(bossName),
    bossReachable: bossPick !== undefined,
    bossPickKey: bossPick?.key ?? null,
    hasBossDoor: !act4,
    nodeRows,
    maxY,
    position: pos ? [pos[0], pos[1]] : null,
    picks,
    scroll: ui.mapScroll,
    keysOwned,
    deckCount: g.run.deck.length,
    relicCount: g.run.relics.length,
    seed: seedLabel(g),
    focusPick: rawFocus !== null && picks.length > 0 ? Math.min(rawFocus, picks.length - 1) : null,
  };
}

function buildCombat(g: GameState, ui: UiState, bundle: ContentBundle, screenFocus: number | null): CombatView {
  const c = g.combat!;
  const intents = getIntents(g, bundle);
  let targetNo = 0;
  // GAP entries are slot padding (the Slime Boss leaves one behind when it
  // splits), not creatures - they must never draw a panel
  // Runic Dome: "You can no longer see enemy intents." The intent, the move
  // name beside it and the incoming total are all reads of the same thing, so
  // all three go dark or the relic hides nothing.
  const blindIntents = g.run.relics.some((r) => r.defId === "RUNIC_DOME");
  const enemies: EnemyPanelView[] = c.monsters.flatMap((m, idx) => {
    if (m.id === "GAP") return [];
    const gone = m.isDead ? ("dead" as const) : m.isEscaped ? ("escaped" as const) : null;
    const info = blindIntents || gone ? null : (intents[idx] ?? null);
    return [{
      key: gone ? null : (keyFor(targetNo++) ?? null),
      slot: idx,
      id: m.id,
      name: toAscii(monsterName(bundle, m.id)),
      hp: m.hp,
      maxHp: m.maxHp,
      block: m.block,
      intent: gone ? null : buildIntentView(bundle, info),
      move: gone || !info ? null : toAscii(prettyMove(m.id, info.moveId)),
      powers: gone ? [] : powerChips(bundle, m.powers),
      gone,
    }];
  });

  const p = c.player;
  const focus = playerFocus(p.powers);
  let orbs: OrbView[] | null = null;
  if (p.orbSlots > 0) {
    orbs = [];
    for (let i = 0; i < p.orbSlots; i++) {
      const orb = p.orbs[i];
      if (!orb) {
        orbs.push({ id: "", letter: "-", name: "(empty)", value: null, empty: true });
      } else {
        orbs.push({
          id: orb.id,
          letter: ORB_LETTERS[orb.id] ?? orbName(bundle, orb.id).slice(0, 1).toUpperCase(),
          name: toAscii(orbName(bundle, orb.id)),
          value: orbDisplayValue(bundle, orb, focus),
          empty: false,
        });
      }
    }
  }
  // previews aim at the enemy under the cursor when there is one, else at the
  // first living target - the same monster a click would hit by default
  const firstAlive = c.monsters.findIndex((m) => !m.isDead && !m.isEscaped);
  const cursorEnemy = cursorEnemyIdx(c, c.player.piles.hand.length, screenFocus);
  const previewTarget = cursorEnemy ?? (firstAlive === -1 ? 0 : firstAlive);
  const previews = getCardPreviews(g, bundle, previewTarget);
  const hand = c.player.piles.hand.map((iid, i) => {
    const card = c.cards[iid]!;
    const def = bundle.cards.get(card.defId);
    const cost = liveInstCost(g, bundle, card);
    return {
      key: keyFor(i),
      name: toAscii(cardName(bundle, card.defId, card.upgrades)),
      cost: instCostLabel(card, cost),
      type: def?.type ?? "?",
      rarity: def?.rarity ?? "?",
      targeted: cardTargetsEnemy(def),
      playable: isPlayable(bundle, card, p.energy, g.run.relics, cost),
      rules: cardRulesText(card.defId, card.upgrades)
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .map(toAscii),
      preview: handPreview(def, card.upgrades, previews[i] ?? null),
    };
  });

  // Resolve the hover focus onto the thing it points at. The enumeration order
  // is hand -> alive enemies -> relics -> potions -> orbs -> stance, and it has
  // to match combatFocus, which builds the tooltip from the same cursor.
  let focusHand: number | null = null;
  let focusEnemy: number | null = null;
  let focusPotionSlot: number | null = null;
  if (screenFocus !== null) {
    const aliveIdx: number[] = [];
    c.monsters.forEach((m, idx) => {
      if (!m.isDead && !m.isEscaped) aliveIdx.push(idx);
    });
    const potionSlots = g.run.potions.map((id, slot) => ({ id, slot })).filter((p) => p.id !== null);
    let k = screenFocus;
    if (k < hand.length) {
      focusHand = k;
    } else if ((k -= hand.length) < aliveIdx.length) {
      // a panel index, not a slot: GAP padding draws no panel
      const slot = aliveIdx[k]!;
      focusEnemy = enemies.findIndex((e) => e.slot === slot);
    } else if ((k -= aliveIdx.length) < g.run.relics.length) {
      // relics do nothing when you press Enter on them; they are already doing it
    } else if ((k -= g.run.relics.length) < potionSlots.length) {
      focusPotionSlot = potionSlots[k]!.slot;
    }
  }

  return {
    kind: "combat",
    turn: c.turn,
    enemies,
    threat: { incoming: blindIntents ? null : incomingDamage(intents, c.monsters), block: p.block },
    you: {
      id: g.run.character,
      name: toAscii(characterName(bundle, g.run.character)),
      hp: g.run.hp,
      maxHp: g.run.maxHp,
      block: p.block,
      energy: p.energy,
      energyMax: p.energyPerTurn,
      stance: p.stance !== "NEUTRAL" ? toAscii(stanceName(bundle, p.stance)) : null,
      stanceColor: p.stance !== "NEUTRAL" ? stanceColor(p.stance) : null,
      mantra: p.mantra > 0 ? p.mantra : null,
      powers: powerChips(bundle, p.powers),
      orbs,
    },
    hand,
    piles: {
      draw: p.piles.draw.length,
      discard: p.piles.discard.length,
      exhaust: p.piles.exhaust.length,
    },
    relics: g.run.relics.map((r) => {
      const name = toAscii(relicName(bundle, r.defId));
      return { name, abbrev: relicAbbrev(name), counter: r.counter };
    }),
    potions: g.run.potions.map((id) => (id === null ? null : potionSlotView(bundle, id))),
    // only the fight you are in: the era stamp keeps the previous combat out
    log: ui.log.filter((l) => l.era === ui.logEra).slice(-8).map((l) => toAscii(l.text)),
    focusHand,
    focusEnemy,
    focusPotionSlot,
  };
}

const REWARD_ICONS: Record<string, string> = {
  gold: "($)",
  potion: "(!)",
  relic: "(*)",
  emeraldKey: "(K)",
};

function buildRewards(g: GameState, room: Extract<RoomState, { kind: "rewards" }>, page: number, focusI: number | null, bundle: ContentBundle): RewardsView {
  const items: RawItem[] = room.entries.map((e, i) => {
    const blocked = rewardBlocked(e, g.run);
    const isCard = e.kind === "card";
    return {
      // the icon and the grouping already say what a row is, so the label is
      // just the thing's name, the way the game lists its spoils
      label: rewardLabel(e, bundle),
      sub: isCard && !e.taken ? firstRulesLine(e.id, e.upgraded ? 1 : 0) : null,
      enabled: blocked === null,
      note: e.taken ? "已拾取" : (blocked ?? rewardAdvisory(e, g.run)),
      action: cmd({ cmd: "takeReward", i }),
    };
  });
  const rows: RewardRowView[] = rewardRows(room.entries).map((row) => {
    if (row.type === "single") {
      const e = row.entry;
      const blocked = rewardBlocked(e, g.run);
      return {
        type: "single" as const,
        i: row.idx,
        icon: REWARD_ICONS[e.kind] ?? "( )",
        label: toAscii(rewardLabel(e, bundle)),
        text:
          e.kind === "relic"
            ? relicText(e.id) || null
            : e.kind === "potion"
              ? potionText(e.id, sacredBark(g)) || null
              : null,
        enabled: blocked === null,
        note: e.taken ? "已拾取" : blocked !== null ? toAscii(blocked) : rewardAdvisory(e, g.run),
      };
    }
    return {
      type: "group" as const,
      kind: row.kind,
      title: row.kind === "card" ? "选择一张牌:" : "选择一件首领遗物:",
      items: row.items.map(({ idx, entry }) => {
        const blocked = rewardBlocked(entry, g.run);
        const up = entry.kind === "card" && entry.upgraded ? 1 : 0;
        const def = entry.kind === "card" ? bundle.cards.get(entry.id) : undefined;
        return {
          i: idx,
          name: toAscii(entry.kind === "card" ? cardName(bundle, entry.id, up) : rewardLabel(entry, bundle)),
          cost: entry.kind === "card" && def ? masterCostLabel(masterCardCost(def, up)) : "",
          cardType: entry.kind === "card" ? (def?.type ?? "?") : "relic",
          rules:
            entry.kind === "card"
              ? cardRulesText(entry.id, up)
                  .split("\n")
                  .filter((l) => l.trim().length > 0)
                  .map(toAscii)
              : entry.kind === "bossRelic"
                ? [relicText(entry.id)].filter((l) => l.length > 0)
                : [],
          enabled: blocked === null,
          note: entry.taken ? "已拾取" : blocked !== null ? toAscii(blocked) : null,
        };
      }),
    };
  });

  // Singing Bowl: one extra row per untaken card reward group, after the
  // groups and before Continue. Picking it swaps the group for Max HP.
  if (g.run.relics.some((r) => r.defId === "SINGING_BOWL")) {
    const seen = new Set<number>();
    for (const e of room.entries) {
      if (e.kind !== "card" || e.taken || seen.has(e.group)) continue;
      seen.add(e.group);
      const i = items.length;
      items.push({ label: "颂钵  最大生命 +2", action: cmd({ cmd: "singingBowl", group: e.group }) });
      rows.push({
        type: "single",
        i,
        icon: "(+)",
        label: toAscii("颂钵  最大生命 +2"),
        text: toAscii("不领取这张牌，最大生命 +2。"),
        enabled: true,
        note: null,
      });
    }
  }

  items.push({
    label: room.source === "boss" ? "进入下一幕" : "继续",
    action: cmd({ cmd: "skipRewards" }),
  });

  return {
    kind: "rewards",
    // the game says enemy, not monster
    title: `战利品 - ${
      room.source === "monster"
        ? "敌人"
        : room.source === "elite"
          ? "精英"
          : room.source === "boss"
            ? "首领"
            : room.source === "cauldron"
              ? "大锅"
              : room.source
    }`,
    rows,
    continueI: items.length - 1,
    list: makeList(items, page, focusI),
  };
}

function buildShop(g: GameState, room: Extract<RoomState, { kind: "shop" }>, page: number, focusI: number | null, bundle: ContentBundle): ShopView {
  const shop = room.shop;
  const gold = g.run.gold;
  const items: RawItem[] = [];
  const cards: ShopCardView[] = [];
  const relics: ShopRowView[] = [];
  const potions: ShopRowView[] = [];
  shop.cards.forEach((slot, idx) => {
    const def = bundle.cards.get(slot.id);
    const up = slot.upgraded ? 1 : 0;
    items.push({
      label: `卡牌   ${cardName(bundle, slot.id, up)} (${def ? masterCostLabel(masterCardCost(def, up)) : "?"})  ${slot.price} 金`,
      sub: null,
      enabled: !slot.sold,
      note: slot.sold ? "已售出" : gold < slot.price ? `需要 ${slot.price} 金` : null,
      action: cmd({ cmd: "shopBuy", kind: "card", idx }),
    });
    cards.push({
      i: items.length - 1,
      name: toAscii(cardName(bundle, slot.id, up)),
      cost: def ? masterCostLabel(masterCardCost(def, up)) : "?",
      cardType: def?.type ?? "?",
      rules: cardRulesText(slot.id, up)
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .map(toAscii),
      price: slot.price,
      sold: slot.sold,
      affordable: gold >= slot.price,
    });
  });
  shop.relics.forEach((slot, idx) => {
    items.push({
      label: `遗物  ${relicName(bundle, slot.id)} (${RARITY_ZH[slot.tier] ?? slot.tier})  ${slot.price} 金`,
      enabled: !slot.sold,
      note: slot.sold ? "已售出" : gold < slot.price ? `需要 ${slot.price} 金` : null,
      action: cmd({ cmd: "shopBuy", kind: "relic", idx }),
    });
    relics.push({
      i: items.length - 1,
      name: toAscii(relicName(bundle, slot.id)),
      tier: RARITY_ZH[slot.tier] ?? slot.tier,
      price: slot.price,
      sold: slot.sold,
      affordable: gold >= slot.price,
      text: relicText(slot.id),
    });
  });
  shop.potions.forEach((slot, idx) => {
    items.push({
      label: `药水 ${potionName(bundle, slot.id)}  ${slot.price} 金`,
      enabled: !slot.sold,
      note: slot.sold ? "已售出" : gold < slot.price ? `需要 ${slot.price} 金` : null,
      action: cmd({ cmd: "shopBuy", kind: "potion", idx }),
    });
    potions.push({
      i: items.length - 1,
      name: toAscii(potionName(bundle, slot.id)),
      tier: RARITY_ZH[bundle.potions.get(slot.id)?.rarity ?? ""] ?? "?",
      price: slot.price,
      sold: slot.sold,
      affordable: gold >= slot.price,
      text: potionText(slot.id, sacredBark(g)),
    });
  });
  items.push({
    label: `从牌组中移除一张牌  ${shop.removalCost} 金`,
    enabled: !shop.removalUsed,
    note: shop.removalUsed ? "已使用" : gold < shop.removalCost ? `需要 ${shop.removalCost} 金` : null,
    action:
      gold >= shop.removalCost
        ? uiAct({ type: "openOverlay", overlay: { kind: "deck", mode: "remove", page: 0 } })
        : uiAct({ type: "toast", text: "金币不足，无法移除卡牌" }),
  });
  const removal = {
    i: items.length - 1,
    price: shop.removalCost,
    used: shop.removalUsed,
    affordable: gold >= shop.removalCost,
  };
  items.push({ label: "离开商店", action: cmd({ cmd: "proceed" }) });
  return {
    kind: "shop",
    title: `商人 - 你有 ${gold} 金`,
    gold,
    cards,
    relics,
    potions,
    removal,
    leave: { i: items.length - 1 },
    list: makeList(items, page, focusI),
  };
}

function buildRest(g: GameState, room: Extract<RoomState, { kind: "rest" }>, page: number, focusI: number | null, bundle: ContentBundle): SimpleListScreen {
  const items: RawItem[] = [];
  const intro: string[] = [];
  if (room.used) {
    intro.push("你已经使用过这个休整处了。");
    items.push({ label: "继续", action: cmd({ cmd: "proceed" }) });
  } else {
    const heal = restHealPreview(g.run);
    const smithable = smithableDeckIndices(g.run, bundle);
    // the game names these in one word, with the detail underneath
    // subs stay short: at 80 columns a button box has 13 usable characters
    // which options exist is a relic question (Coffee Dripper, Fusion Hammer,
    // Girya, Peace Pipe, Shovel) - the engine owns the table
    const has = (id: string): boolean => g.run.relics.some((r) => r.defId === id);
    if (!has("COFFEE_DRIPPER")) {
      items.push({
        label: "休整",
        sub: `回复 ${heal} 生命`,
        action: cmd({ cmd: "restOption", kind: "rest" }),
      });
    }
    if (!has("FUSION_HAMMER")) {
      items.push({
        label: "锻造",
        sub: "升级一张牌",
        enabled: smithable.length > 0,
        note: smithable.length === 0 ? "没有可升级的牌" : null,
        action: uiAct({ type: "openOverlay", overlay: { kind: "deck", mode: "smith", page: 0 } }),
      });
    }
    if (canRecall(g.run, room.used)) {
      items.push({
        label: "追忆",
        sub: "取走红宝石钥匙",
        action: cmd({ cmd: "restOption", kind: "recall" }),
      });
    }
    const lifts = g.run.relics.find((r) => r.defId === "GIRYA")?.counter ?? 0;
    if (has("GIRYA")) {
      items.push({
        label: "举重",
        sub: "获得 1 点力量",
        enabled: lifts < 3,
        note: lifts >= 3 ? "已经举不动了" : null,
        action: cmd({ cmd: "restOption", kind: "lift" }),
      });
    }
    if (has("PEACE_PIPE")) {
      items.push({
        label: "吸烟",
        sub: "移除一张牌",
        enabled: g.run.deck.length > 0,
        note: g.run.deck.length === 0 ? "牌组是空的" : null,
        action: cmd({ cmd: "restOption", kind: "toke" }),
      });
    }
    if (has("SHOVEL")) {
      items.push({
        label: "挖掘",
        sub: "获得一件遗物",
        action: cmd({ cmd: "restOption", kind: "dig" }),
      });
    }
    items.push({ label: "离开", action: cmd({ cmd: "proceed" }) });
  }
  return { kind: "rest", title: "休整处", intro, list: makeList(items, page, focusI) };
}

function buildTreasure(
  g: GameState,
  room: Extract<RoomState, { kind: "treasure" }>,
  ui: UiState,
  page: number,
  focusI: number | null,
  bundle: ContentBundle,
): SimpleListScreen {
  const chest = room.chest;
  // The relic is decided at setup (the pools are shuffled at run start), so the
  // chest can show what is in it before you trade it for the key. DEVIATION:
  // the real game reveals on opening, one click later; the information is the
  // same, and choosing the key blind was worse.
  const relic = chest.opened ? null : toAscii(relicName(bundle, peekRelicFromPool(g.run, chest.relicTier)));
  const intro = [chest.opened ? (ui.lastLoot ?? "宝箱已打开。") : `里面装着: ${relic}`];
  const items: RawItem[] = [];
  if (!chest.opened) {
    items.push({ label: "打开宝箱", action: cmd({ cmd: "openChest" }) });
    if (chest.sapphireKeyAvailable) {
      items.push({
        label: "取走蓝宝石钥匙",
        sub: `放弃 ${relic}`,
        action: cmd({ cmd: "takeSapphireKey" }),
      });
    }
  } else {
    items.push({ label: "继续", action: cmd({ cmd: "proceed" }) });
  }
  return { kind: "treasure", title: chestTitle(chest.size), intro: intro.map(toAscii), list: makeList(items, page, focusI) };
}

/** Event prose is translated as a table, but some options splice a live
 *  content name into it ("Lose Defend", "Offer Burning Blood"). Replace those
 *  names with the same Chinese labels the rest of the UI uses. Match whole
 *  ASCII words only so a short name cannot rewrite part of a longer one. */
function zhEventContentNames(text: string, bundle: ContentBundle): string {
  const names = [
    ...[...bundle.cards.values()].map((def) => ({ en: def.name, zh: cardName(bundle, def.id) })),
    ...[...bundle.relics.values()].map((def) => ({ en: def.name, zh: relicName(bundle, def.id) })),
    ...[...bundle.potions.values()].map((def) => ({ en: def.name, zh: potionName(bundle, def.id) })),
  ]
    .filter((n) => n.en.length > 0 && n.en !== n.zh)
    .sort((a, b) => b.en.length - a.en.length);
  let out = text;
  for (const n of names) {
    const escaped = n.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, "g"), () => n.zh);
  }
  return out;
}

function buildEvent(g: GameState, room: Extract<RoomState, { kind: "event" }>, page: number, focusI: number | null, bundle: ContentBundle): SimpleListScreen {
  const title = eventTitle(bundle, room.eventId).toUpperCase();
  const view = buildEventView(g, bundle);
  if (!view) {
    return {
      kind: "event",
      title: toAscii(title),
      intro: ["走廊空无一物，没有任何动静。"],
      list: makeList([{ label: "离开", action: cmd({ cmd: "eventOption", i: 0 }) }], 0),
    };
  }
  const localize = (text: string): string => {
    const translated = zhEventText(text);
    return toAscii(zhEventContentNames(translated, bundle));
  };
  if (view.matchKeep) {
    const mk = view.matchKeep;
    const opts = view.options;
    const count = mk.phase === "flip" ? Math.min(opts.length, mk.promptI) : Math.min(opts.length, mk.promptI + 1);
    let focusIdx: number;
    if (mk.phase === "flip") {
      focusIdx = focusI !== null && focusI >= 0 && focusI < count ? focusI : mk.defaultFocus;
    } else {
      focusIdx = mk.promptI;
    }
    focusIdx = Math.max(0, Math.min(focusIdx, count - 1));
    const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
    const items: ListItemView[] = opts.slice(0, count).map((opt, i) => {
      let key = ".";
      if (i < mk.promptI) {
        if (mk.phase === "flip" && opt.enabled) {
          if (focusIdx < 10) key = i < 10 ? digits[i]! : ".";
          else if (i === 10) key = "1";
          else if (i === 11) key = "2";
        }
      } else {
        key = "1";
      }
      return {
        key,
        i,
        label: localize(opt.label),
        sub: null,
        enabled: i < mk.promptI ? mk.phase === "flip" && opt.enabled : opt.enabled,
        note: null,
        action: cmd({ cmd: "eventOption", i }),
      };
    });
    return {
      kind: "event",
      title: toAscii(title),
      intro: [localize(view.summary)],
      list: { items, page: 0, pages: 1, total: count, focusI: focusIdx },
      matchKeep: mk,
    };
  }
  const items: RawItem[] = view.options.map((opt, i) => ({
    label: localize(opt.label),
    enabled: opt.enabled,
    note: opt.enabled ? null : "不可用",
    action: cmd({ cmd: "eventOption", i }),
  }));
  return {
    kind: "event",
    title: toAscii(title),
    intro: [localize(view.summary)],
    list: makeList(items, page, focusI),
  };
}

function buildGameOver(g: GameState, room: Extract<RoomState, { kind: "gameOver" }>, page: number, focusI: number | null, bundle: ContentBundle): GameOverView {
  const name = characterName(bundle, g.run.character);
  const score = scoreRun(g.run, bundle);
  const scoreRows = score.rows.map((r) => ({
    label: toAscii(scoreRowLabel(r)),
    points: r.points,
    pointsText: scorePointsText(r.points),
  }));
  const scorePages = Math.max(1, Math.ceil(scoreRows.length / GAME_OVER_SCORE_PAGE_ITEMS));
  const scorePage = Math.max(0, Math.min(page, scorePages - 1));
  const elapsed = formatPlayTime(g.run.score?.playTimeMs ?? 0);
  const items: RawItem[] = [
    { label: "再来一局", sub: "同样的英雄，下一个种子", action: uiAct({ type: "rerun" }) },
    { label: "主菜单", sub: "返回主菜单", action: uiAct({ type: "backToMenu" }) },
  ];
  return {
    kind: "gameOver",
    title: gameOverTitle(room.victory, g.run.act),
    victory: room.victory,
    subtitle: toAscii(gameOverSubtitle(room.victory, g.run.act)),
    stats: [
      toAscii(`${name} - 进阶 ${g.run.ascension}`),
      toAscii(`第 ${g.run.floor} 层 - 第 ${g.run.act} 幕`),
      toAscii(`种子 ${seedLabel(g)}`),
    ],
    elapsed,
    scoreRows,
    scorePage,
    scorePages,
    totalScore: score.totalScore,
    list: makeList(items, 0, focusI),
  };
}

// --- overlays -----------------------------------------------------------------------

/** Pending-choice titles and option labels often carry raw content names
 * ("event:livingWall", "Attack Potion", "Masterful Stab"). Translate them with
 * the same tables the rest of the UI uses. */
function choiceTitle(bundle: ContentBundle, reason: string): string {
  if (reason.startsWith("event:")) return eventTitle(bundle, reason.slice(6));
  const described = describeChoiceReason(reason);
  return described === reason ? zhChoiceLabel(bundle, reason) : described;
}

let choiceLabelZh: Map<string, string> | undefined;

function zhChoiceLabel(bundle: ContentBundle, label: string): string {
  if (!choiceLabelZh) {
    choiceLabelZh = new Map([
      ["Skip", "跳过"],
      ["Calm", "平静"],
      ["Wrath", "愤怒"],
    ]);
    for (const def of bundle.cards.values()) {
      const zh = cardName(bundle, def.id);
      if (zh !== def.name) choiceLabelZh.set(def.name, zh);
    }
    for (const def of bundle.relics.values()) {
      const zh = relicName(bundle, def.id);
      if (zh !== def.name) choiceLabelZh.set(def.name, zh);
    }
    for (const def of bundle.potions.values()) {
      const zh = potionName(bundle, def.id);
      if (zh !== def.name) choiceLabelZh.set(def.name, zh);
    }
  }
  const known = choiceLabelZh.get(label);
  if (known !== undefined) return known;
  // Wish's three rewards are assembled from live numbers at resolution time.
  let m = /^Gain (\d+) Plated Armor$/.exec(label);
  if (m) return `获得 ${m[1]} 点多层护甲`;
  m = /^Gain (\d+) Strength$/.exec(label);
  if (m) return `获得 ${m[1]} 点力量`;
  m = /^Gain (\d+) Gold$/.exec(label);
  if (m) return `获得 ${m[1]} 金币`;
  return label;
}

function buildChoiceOverlay(g: GameState, pending: PendingChoice, ui: UiState, focusI: number | null, bundle: ContentBundle): OverlayView {
  const req = pending.request;
  const min = req.kind === "cards" ? req.min : req.kind === "option" ? 1 : 0;
  const max = req.kind === "cards" ? req.max : req.kind === "option" ? 1 : req.iids.length;
  const canCancel = req.kind === "cards" && req.canCancel;
  const title =
    req.kind === "cards"
      ? choiceTitle(bundle, req.reason)
      : req.kind === "option"
        ? choiceTitle(bundle, req.reason)
        : "选择要弃掉的牌";
  const constraint = req.kind === "scry" ? "任意张" : min === max ? `恰好 ${min} 张` : `${min}-${max} 张`;
  const single = req.kind === "option" || (min === 1 && max === 1);

  let raw: RawItem[];
  if (req.kind === "option") {
    raw = req.options.map((opt) => ({ label: zhChoiceLabel(bundle, opt) }));
  } else {
    // "custom" pile choices outside combat reference DECK indices (Neow flows);
    // everything else references combat card instance ids.
    const deckMode = !g.combat;
    raw = req.iids.map((iid, i) => {
      let label: string;
      if (deckMode) {
        const mc = g.run.deck[iid];
        const def = mc ? bundle.cards.get(mc.defId) : undefined;
        label = mc
          ? `${cardName(bundle, mc.defId, mc.upgrades)} (${def ? masterCostLabel(masterCardCost(def, mc.upgrades)) : "?"})`
          : `deck #${iid}`;
      } else {
        const card = g.combat?.cards[iid];
        label = card ? `${cardName(bundle, card.defId, card.upgrades)} (${instCostLabel(card, liveInstCost(g, bundle, card))})` : `card #${iid}`;
      }
      if (req.kind === "scry" && i === 0) label += "  (top of draw)";
      return { label };
    });
  }
  return {
    kind: "choice",
    title: toAscii(title),
    constraint,
    list: makeList(raw, ui.choicePage, focusI),
    selected: [...ui.choiceSel],
    min,
    max,
    canCancel,
    single,
  };
}

function pileTitle(g: GameState, pile: PileName, count: number): string {
  // Frozen Eye exposes the draw pile's real order; without it the order is
  // hidden information and the list below is sorted by name.
  const note =
    pile === "draw" ? (g.run.relics.some((r) => r.defId === "FROZEN_EYE") ? "（真实顺序）" : "（顺序隐藏 - 已排序）") : "";
  return `${pileName(pile)} - ${count} 张牌${note}`;
}

/** Cards of a combat pile in the pile's own order. The overlay sorts the draw
 *  pile by name (its real order is hidden information) unless Frozen Eye is
 *  held. Shared by the overlay list builder and the focus tooltip so the two
 *  can never disagree on ordering. */
function pileEntries(g: GameState, pile: PileName): { iid: number; card: CardInstance }[] {
  const c = g.combat;
  if (!c) return [];
  const out: { iid: number; card: CardInstance }[] = [];
  for (const iid of c.player.piles[pile]) {
    const card = c.cards[iid];
    if (card) out.push({ iid, card });
  }
  return out;
}

// --- inspectables ---------------------------------------------------------------------
//
// One resolver for "every card, relic and potion this place is showing", in
// the same order the cursor walks them. The focus code and the inspect
// overlay both index into it, so the two can never disagree about which item
// index 3 is - the class of bug that used to make [i] on the rewards screen
// open the wrong card once one had been taken.

/** Sacred Bark doubles potion potency, and the corpus writes potion text as
 *  [base|doubled], so every potion string has to know whether it is held. */
function sacredBark(g: GameState): boolean {
  return g.run.relics.some((r) => r.defId === "SACRED_BARK");
}

interface InspectBase {
  /** index within the source's own addressing (deck slot, reward entry,
   *  potion slot, list index...) so callers can map a cursor onto a ref */
  at: number;
  /** what Enter does on this item, or null when there is nothing to do */
  enter: KeyAction | null;
}

/** Enter in the inspector has to behave exactly like Enter on the thing's own
 *  row, refusal included: a sold shop slot or a reward you cannot take says so
 *  instead of firing the command. Mirrors selectItem in input/keymap.ts. */
function enterOr(blocked: string | null, action: KeyAction): KeyAction {
  return blocked === null ? action : uiAct({ type: "toast", text: toAscii(blocked) });
}

type InspectRef =
  | (InspectBase & { kind: "card"; defId: string; upgrades: number; cost: string })
  | (InspectBase & { kind: "relic"; defId: string })
  | (InspectBase & { kind: "potion"; defId: string });

function masterCard(bundle: ContentBundle, defId: string, upgrades: number, at: number): InspectRef {
  const def = bundle.cards.get(defId);
  return {
    kind: "card",
    at,
    enter: null,
    defId,
    upgrades,
    cost: def ? masterCostLabel(masterCardCost(def, upgrades)) : "?",
  };
}

/** Everything inspectable in `source`, in cursor order. */
function inspectables(g: GameState, source: InspectSource, bundle: ContentBundle): InspectRef[] {
  switch (source.of) {
    case "hand": {
      const c = g.combat;
      if (!c) return [];
      return c.player.piles.hand.flatMap((iid, at) => {
        const card = c.cards[iid];
        return card ? [{ kind: "card" as const, at, enter: null, defId: card.defId, upgrades: card.upgrades, cost: instCostLabel(card, liveInstCost(g, bundle, card)) }] : [];
      });
    }
    case "deck":
      return g.run.deck.map((mc, at) => masterCard(bundle, mc.defId, mc.upgrades, at));
    case "pile":
      return pileEntries(g, source.pile).map(({ card }, at) => ({
        kind: "card" as const,
        at,
        enter: null,
        defId: card.defId,
        upgrades: card.upgrades,
        cost: instCostLabel(card, liveInstCost(g, bundle, card)),
      }));
    case "relics":
      return g.run.relics.map((r, at) => ({ kind: "relic" as const, at, enter: null, defId: r.defId }));
    case "potions":
      return g.run.potions.flatMap((id, slot) =>
        id === null
          ? []
          : [
              {
                kind: "potion" as const,
                at: slot,
                enter: uiAct({ type: "openOverlay", overlay: { kind: "potionMenu", slot } }),
                defId: id,
              },
            ],
      );
    case "reward": {
      const room = g.run.room;
      if (room?.kind !== "rewards") return [];
      return room.entries.flatMap((e, at) => {
        // same note the row shows, so the refusal reads the same either way
        const blocked = e.taken ? "已拾取" : rewardBlocked(e, g.run);
        const enter = enterOr(blocked, cmd({ cmd: "takeReward", i: at }));
        if (e.kind === "card") {
          const up = e.upgraded ? 1 : 0;
          return [{ ...masterCard(bundle, e.id, up, at), enter }];
        }
        if (e.kind === "relic" || e.kind === "bossRelic") return [{ kind: "relic" as const, at, enter, defId: e.id }];
        if (e.kind === "potion") return [{ kind: "potion" as const, at, enter, defId: e.id }];
        return []; // gold and keys have nothing to read
      });
    }
    case "shop": {
      const room = g.run.room;
      if (room?.kind !== "shop") return [];
      const shop = room.shop;
      // the same order buildShop pushes them, so `at` IS the list index
      const out: InspectRef[] = [];
      const buy = (kind: "card" | "relic" | "potion", idx: number, sold: boolean): KeyAction =>
        enterOr(sold ? "已售出" : null, cmd({ cmd: "shopBuy", kind, idx }));
      shop.cards.forEach((slot, idx) => {
        out.push({ ...masterCard(bundle, slot.id, 0, out.length), enter: buy("card", idx, slot.sold) });
      });
      shop.relics.forEach((slot, idx) => {
        out.push({ kind: "relic", at: out.length, enter: buy("relic", idx, slot.sold), defId: slot.id });
      });
      shop.potions.forEach((slot, idx) => {
        out.push({ kind: "potion", at: out.length, enter: buy("potion", idx, slot.sold), defId: slot.id });
      });
      return out;
    }
    case "choice": {
      const req = g.pending?.request;
      if (!req) return [];
      if (req.kind === "option") {
        if (!req.cardIds) return [];
        return req.cardIds.flatMap((defId, at) =>
          defId !== null && bundle.cards.has(defId) ? [masterCard(bundle, defId, 0, at)] : [],
        );
      }
      const c = g.combat;
      return req.iids.flatMap((iid, at) => {
        if (!c) {
          const mc = g.run.deck[iid];
          return mc ? [masterCard(bundle, mc.defId, mc.upgrades, at)] : [];
        }
        const card = c.cards[iid];
        return card ? [{ kind: "card" as const, at, enter: null, defId: card.defId, upgrades: card.upgrades, cost: instCostLabel(card, liveInstCost(g, bundle, card)) }] : [];
      });
    }
  }
}

/** The inspect target for a cursor sitting at `at` within `source`. Falls
 *  back to the first item, which is what [i] with no cursor should open. */
function inspectAt(g: GameState, source: InspectSource, bundle: ContentBundle, at: number | null): { source: InspectSource; index: number } | null {
  const refs = inspectables(g, source, bundle);
  if (refs.length === 0) return null;
  const index = at === null ? 0 : refs.findIndex((r) => r.at === at);
  return { source, index: index < 0 ? 0 : index };
}

/** One inspected item, rendered as the big box in render/overlays.ts. */
function describeInspect(
  g: GameState,
  source: InspectSource,
  ref: InspectRef,
  index: number,
  count: number,
  bundle: ContentBundle,
): OverlayView {
  const common = { kind: "inspect" as const, source, enter: ref.enter, index, count };
  if (ref.kind === "relic") {
    const def = bundle.relics.get(ref.defId);
    return {
      ...common,
      chip: "遗物",
      name: toAscii(relicName(bundle, ref.defId)),
      cost: null,
      color: TIP_COLOR.relic,
      type: `遗物 - ${RARITY_ZH[def?.tier ?? ""] ?? "?"}`,
      targeted: false,
      rules: relicLines(ref.defId),
      keywords: relicGlossary(ref.defId),
      alt: null,
    };
  }
  if (ref.kind === "potion") {
    const def = bundle.potions.get(ref.defId);
    const doubled = sacredBark(g);
    return {
      ...common,
      chip: "药水",
      name: toAscii(potionName(bundle, ref.defId)),
      cost: null,
      color: TIP_COLOR.potion,
      type: `药水 - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}`,
      targeted: def?.targeted ?? false,
      rules: potionLines(ref.defId, doubled),
      keywords: potionGlossary(ref.defId, doubled),
      alt: null,
    };
  }
  const def = bundle.cards.get(ref.defId);
  // github.com/anthonykrivonos/slay-the-cli/issues/17: a card reads as both of
  // its printed states. The corpus writes card text as [base|upgraded], so
  // those two ARE the states; a Searing Blow at +3 sits in the upgraded one.
  // Curses and statuses have no second state (canSmith).
  const twoStates = def !== undefined && def.type !== "curse" && def.type !== "status";
  const altUp = ref.upgrades > 0 ? 0 : 1;
  return {
    ...common,
    chip: "卡牌",
    name: toAscii(cardName(bundle, ref.defId, ref.upgrades)),
    cost: ref.cost,
    color: CARD_TYPE_ACCENTS[def?.type ?? ""] ?? TIP_COLOR.card,
    type: `${TYPE_ZH[def?.type ?? ""] ?? "?"} - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}`,
    targeted: cardTargetsEnemy(def),
    rules: cardRules(ref.defId, ref.upgrades),
    keywords: cardGlossary(ref.defId, ref.upgrades),
    alt: twoStates
      ? {
          name: toAscii(cardName(bundle, ref.defId, altUp)),
          // the PRINTED cost of the other state: a live discount (Snecko Eye,
          // Setup) belongs to the instance in front of you, not to the
          // hypothetical beside it
          cost: masterCostLabel(masterCardCost(def, altUp)),
          rules: cardRules(ref.defId, altUp),
          keywords: cardGlossary(ref.defId, altUp),
          side: ref.upgrades > 0 ? "left" : "right",
        }
      : null,
  };
}

/** Card rules as display lines: blank lines dropped, sanitized for rendering. */
function cardRules(defId: string, upgrades: number): string[] {
  return cardRulesText(defId, upgrades)
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map(toAscii);
}

/** The settings overlay. It is the one overlay that opens without a run, so it
 *  is built from UiState alone and both buildView branches can reach it. Rows
 *  are ordinary list items, which is what makes the existing list renderer and
 *  the keymap's paged-list tail work on it unchanged. */
function buildSettingsOverlay(ui: UiState, focusI: number | null): Extract<OverlayView, { kind: "list" }> {
  const items: RawItem[] = [
    {
      label: `vim 键位  ${ui.vimKeys ? "[x]" : "[ ]"}`,
      sub: "hjkl 移动光标；日志改到 [L]",
      action: uiAct({ type: "toggleVimKeys" }),
    },
    {
      label: `主题  ${ui.theme === "light" ? "浅色" : "深色"}`,
      sub: "浅色是白底深字，适合浏览器；深色是终端默认的黑底",
      action: uiAct({ type: "toggleTheme" }),
    },
  ];
  // the cursor starts on the first row so Enter toggles straight away
  return { kind: "list", id: "settings", title: "设置", list: makeList(items, 0, focusI ?? 0) };
}

/** Focus + tooltip for the settings overlay, without a GameState (overlayFocus
 *  needs one, and the menu has none). */
function settingsFocus(o: Extract<OverlayView, { kind: "list" }>, accent: string): FocusInfo {
  const idx = o.list.focusI;
  return {
    count: o.list.total,
    idx,
    tooltip: idx !== null ? tipChoiceItem(o.list, idx, accent) : null,
  };
}

// --- compendium ------------------------------------------------------------

/** The main-menu compendium: categories -> entries -> one entry's details.
 *  It never has a GameState, so every number is the bare, relic-free base. */
function buildCompendiumOverlay(
  top: Extract<Overlay, { kind: "compendium" | "compendiumList" | "compendiumDetail" }>,
  focusI: number | null,
  bundle: ContentBundle,
): OverlayView {
  if (top.kind === "compendium") {
    const items: RawItem[] = COMPENDIUM_CATEGORIES.map((cat, from) => {
      const count = compendiumEntries(cat.id, bundle).length;
      return {
        label: cat.label,
        sub: `${count} ${cat.unit}`,
        action: uiAct({
          type: "openOverlay",
          overlay: { kind: "compendiumList", category: cat.id, page: 0, from },
        }),
      };
    });
    return { kind: "list", id: "compendium", title: "图鉴 - 选择分类", list: makeList(items, 0, focusI ?? 0) };
  }
  if (top.kind === "compendiumList") {
    const cat = compendiumCategory(top.category);
    const entries = compendiumEntries(top.category, bundle);
    const items: RawItem[] = entries.map((e, index) => ({
      label: e.name,
      sub: e.sub,
      action: uiAct({
        type: "openOverlay",
        overlay: { kind: "compendiumDetail", category: top.category, entryId: e.id, index },
      }),
    }));
    // Land the cursor on the first row of the page that was asked for, so
    // Enter works immediately and arrow keys continue from that row.
    const first = entries.length > 0 ? Math.min(top.page * LIST_PAGE_SIZE, entries.length - 1) : null;
    return {
      kind: "list",
      id: "compendiumList",
      title: `${cat.label} - ${entries.length} ${cat.unit}`,
      list: makeList(items, top.page, focusI ?? first),
    };
  }
  const view = describeCompendiumEntry(top.category, top.entryId, bundle);
  const entries = compendiumEntries(top.category, bundle);
  const at = entries.findIndex((e) => e.id === top.entryId);
  if (at < 0 || entries.length < 2) return { ...view, prev: null, next: null };
  const neighbor = (delta: 1 | -1): KeyAction => {
    const index = (at + delta + entries.length) % entries.length;
    return uiAct({ type: "compendiumMove", entryId: entries[index]!.id, index });
  };
  return { ...view, prev: neighbor(-1), next: neighbor(1) };
}

function plainLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map(toAscii);
}

function describeCompendiumEntry(
  category: CompendiumCategoryId,
  entryId: string,
  bundle: ContentBundle,
): Omit<Extract<OverlayView, { kind: "compendiumDetail" }>, "prev" | "next"> {
  if (category === "relic") {
    const def = bundle.relics.get(entryId);
    return {
      kind: "compendiumDetail",
      name: toAscii(relicName(bundle, entryId)),
      cost: null,
      color: TIP_COLOR.relic,
      type: `遗物 - ${RARITY_ZH[def?.tier ?? ""] ?? "?"}`,
      targeted: false,
      rules: relicLines(entryId).map(toAscii),
      keywords: relicGlossary(entryId),
      alt: null,
    };
  }
  if (category === "potion") {
    const def = bundle.potions.get(entryId);
    return {
      kind: "compendiumDetail",
      name: toAscii(potionName(bundle, entryId)),
      cost: null,
      color: TIP_COLOR.potion,
      type: `药水 - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}`,
      targeted: def?.targeted ?? false,
      // false: the bare bottle, without Sacred Bark's doubling
      rules: plainLines(potionText(entryId, false)),
      keywords: potionGlossary(entryId, false),
      alt: null,
    };
  }
  if (category === "power") {
    const def = bundle.powers.get(entryId);
    const kind = powerKindOf(bundle, entryId);
    return {
      kind: "compendiumDetail",
      name: toAscii(powerName(bundle, entryId)),
      cost: null,
      color: POWER_COLOR[kind]!,
      type: `效果 - ${POWER_KIND_ZH[kind]}`,
      targeted: false,
      // undefined keeps X (Y) as the placeholder; no relic rewrites follow
      rules: plainLines(powerText(entryId)),
      keywords: glossary([powerRawText(entryId)]),
      alt: null,
    };
  }
  const def = bundle.cards.get(entryId);
  const base = {
    name: toAscii(cardName(bundle, entryId, 0)),
    cost: def ? masterCostLabel(masterCardCost(def, 0)) : null,
    rules: cardRules(entryId, 0),
    keywords: cardGlossary(entryId, 0),
  };
  let alt: { name: string; cost: string | null; rules: string[]; keywords: Keyword[] } | null = null;
  // Curses and statuses have no second printed state. A few cards (BETA)
  // have an upgraded name but identical numbers and text, so no second card.
  if (def !== undefined && def.type !== "curse" && def.type !== "status") {
    const up = {
      name: toAscii(cardName(bundle, entryId, 1)),
      cost: masterCostLabel(masterCardCost(def, 1)),
      rules: cardRules(entryId, 1),
      keywords: cardGlossary(entryId, 1),
    };
    if (
      up.cost !== base.cost ||
      up.rules.join("\n") !== base.rules.join("\n") ||
      JSON.stringify(up.keywords) !== JSON.stringify(base.keywords)
    ) {
      alt = up;
    }
  }
  return {
    kind: "compendiumDetail",
    ...base,
    color: CARD_TYPE_ACCENTS[def?.type ?? ""] ?? TIP_COLOR.card,
    type: `${TYPE_ZH[def?.type ?? ""] ?? "?"} - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}`,
    targeted: cardTargetsEnemy(def),
    alt,
  };
}

// --- status-effect browser -------------------------------------------------

/** The combatants the browser lists: the hero first, then every enemy still
 *  standing, in the order the combat panels number them. */
function powerActors(g: GameState): PowerActor[] {
  const c = g.combat;
  if (!c) return [];
  const actors: PowerActor[] = [{ of: "player" }];
  c.monsters.forEach((m, idx) => {
    if (m.id === "GAP" || m.isDead || m.isEscaped) return;
    actors.push({ of: "enemy", idx });
  });
  return actors;
}

/** An enemy that died or fled while the browser was open is gone from it. */
function actorStillHere(g: GameState, actor: PowerActor): boolean {
  if (actor.of === "player") return g.combat !== null;
  const m = g.combat?.monsters[actor.idx];
  return m !== undefined && m.id !== "GAP" && !m.isDead && !m.isEscaped;
}

function actorPowers(g: GameState, actor: PowerActor): { id: string; amount: number }[] {
  const c = g.combat;
  if (!c) return [];
  if (actor.of === "player") return c.player.powers;
  return c.monsters[actor.idx]?.powers ?? [];
}

function visiblePowers(g: GameState, bundle: ContentBundle, actor: PowerActor): { id: string; amount: number }[] {
  // hidden powers are engine bookkeeping, the same ones the chip row drops
  return actorPowers(g, actor).filter((p) => bundle.powers.get(p.id)?.hidden !== true);
}

function powerActorName(g: GameState, bundle: ContentBundle, actor: PowerActor): string {
  if (actor.of === "player") return `玩家 - ${characterName(bundle, g.run.character)}`;
  const m = g.combat?.monsters[actor.idx];
  if (!m || !actorStillHere(g, actor)) return "(已消失)";
  const no = powerActors(g).filter((a) => a.of === "enemy").findIndex((a) => a.of === "enemy" && a.idx === actor.idx) + 1;
  return `敌人 [${no}] ${monsterName(bundle, m.id)}`;
}

function powerActorLine(g: GameState, actor: PowerActor): string {
  if (actor.of === "player") return `生命 ${g.run.hp}/${g.run.maxHp}  格挡 ${g.combat?.player.block ?? 0}`;
  const m = g.combat?.monsters[actor.idx];
  if (!m || !actorStillHere(g, actor)) return "";
  return `生命 ${m.hp}/${m.maxHp}  格挡 ${m.block}`;
}

const POWER_KIND_ZH: Record<string, string> = { buff: "增益", debuff: "减益" };
const POWER_COLOR: Record<string, string> = { buff: "#6fce87", debuff: "#e06a7a" };

function powerKindOf(bundle: ContentBundle, defId: string): "buff" | "debuff" {
  return bundle.powers.get(defId)?.kind === "debuff" ? "debuff" : "buff";
}

/** Rule text for one power, read against the live combat state: the corpus
 *  sentence with this stack count filled in, and where a relic changes the
 *  engine's damage math (so the numbers in that sentence) the relic's own
 *  line says what changed. Nothing here is cached: every frame re-reads the
 *  stack and the relic list. */
function powerRuleLines(
  g: GameState,
  bundle: ContentBundle,
  actor: PowerActor,
  powerId: string,
  amount: number,
): { rules: string[]; keywords: Keyword[] } {
  const raw = powerRawText(powerId);
  let text = powerText(powerId, amount);
  const held = new Set(g.run.relics.map((r) => r.defId));
  const notes: string[] = [];
  if (actorStillHere(g, actor)) {
    if (powerId === "VULNERABLE" && text.includes("50%")) {
      if (actor.of === "enemy" && held.has("PAPER_PHROG")) {
        text = text.replace("50%", "75%");
        notes.push(`${relicName(bundle, "PAPER_PHROG")}：易伤加成从 50% 提高到 75%，受到的攻击伤害为 1.75 倍。`);
      } else if (actor.of === "player" && held.has("ODD_MUSHROOM")) {
        text = text.replace("50%", "25%");
        notes.push(`${relicName(bundle, "ODD_MUSHROOM")}：你受到的易伤加成从 50% 降低到 25%，受到的攻击伤害为 1.25 倍。`);
      }
    }
    if (powerId === "WEAK" && actor.of === "enemy" && held.has("PAPER_KRANE") && text.includes("25%")) {
      text = text.replace("25%", "40%");
      notes.push(`${relicName(bundle, "PAPER_KRANE")}：虚弱减伤从 25% 提高到 40%，造成的攻击伤害为 0.6 倍。`);
    }
  }
  const rules = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map(toAscii);
  if (notes.length > 0) {
    rules.push("");
    for (const n of notes) rules.push(toAscii(n));
  }
  return { rules, keywords: glossary([raw]) };
}

function buildOverlay(g: GameState, top: Overlay, ui: UiState, focusI: number | null, bundle: ContentBundle): OverlayView {
  switch (top.kind) {
    case "confirmQuit":
      return { kind: "confirmQuit" };
    case "settings":
      return buildSettingsOverlay(ui, focusI);
    // read-only: buildMap already answers "what is ahead", and the overlay
    // simply never wires its picks to travel
    case "map":
      return { kind: "map", map: buildMap(g, ui, bundle) };
    case "log": {
      const shown = ui.log.slice(-100);
      return {
        kind: "log",
        title: `战斗日志 - ${ui.log.length} 条`,
        lines: shown.map((l) => toAscii(l.text)),
        // everything above this belongs to an earlier fight (rendered dim)
        currentFrom: Math.max(0, currentEraStart(ui) - (ui.log.length - shown.length)),
      };
    }
    case "deck": {
      const deck = g.run.deck;
      const shopRoom = g.run.room?.kind === "shop" ? g.run.room : null;
      const title =
        top.mode === "view"
          ? `牌组 - ${deck.length} 张`
          : top.mode === "smith"
            ? "升级一张牌"
            : `移除一张牌 (${shopRoom?.shop.removalCost ?? "?"} 金)`;
      const items: RawItem[] = deck.map((mc, deckIdx) => {
        const def = bundle.cards.get(mc.defId);
        const smithOk = top.mode !== "smith" || canSmithMaster(bundle, mc);
        // a REMOVE screen never offers a bottled card (the merchant's purge is
        // one; the engine refuses it too). ENGINE-GAP: it should also drop
        // Ascender's Bane and the other unremovable curses, but that list
        // lives in the content bundle and the shop path never consults it.
        const removeOk = top.mode !== "remove" || !mc.bottled;
        return {
          // the bottle tag is the only place a bottled card announces itself
          label:
            `${cardName(bundle, mc.defId, mc.upgrades)} (${def ? masterCostLabel(masterCardCost(def, mc.upgrades)) : "?"}) [${TYPE_ZH[def?.type ?? ""] ?? "?"}]` +
            (mc.bottled ? " [已装瓶]" : ""),
          enabled: smithOk && removeOk,
          note: !smithOk ? "无法升级" : !removeOk ? "已装瓶" : null,
          action:
            top.mode === "smith"
              ? cmd({ cmd: "restOption", kind: "smith", deckIdx })
              : top.mode === "remove"
                ? cmd({ cmd: "shopRemove", deckIdx })
                : uiAct({ type: "openOverlay", overlay: { kind: "inspect", source: { of: "deck" }, index: deckIdx } }),
        };
      });
      return { kind: "list", id: "deck", title, list: makeList(items, top.page, focusI) };
    }
    case "relics": {
      const items: RawItem[] = g.run.relics.map((r) => ({
        // charges left, or "spent" once a countdown relic has run out - it
        // stays in the row doing nothing, so say so
        label:
          relicName(bundle, r.defId) +
          (r.counter > 0
            ? `  (${r.counter})`
            : bundle.relics.get(r.defId)?.countsDown === true
              ? "  (spent)"
              : ""),
        sub: relicText(r.defId) || null,
        action: null,
      }));
      if (items.length === 0) items.push({ label: "(none)", enabled: false, action: null });
      return { kind: "list", id: "relics", title: `遗物 - ${g.run.relics.length}`, list: makeList(items, top.page, focusI) };
    }
    case "pile": {
      const c = g.combat;
      const iids = c ? c.player.piles[top.pile] : [];
      const frozenEye = g.run.relics.some((r) => r.defId === "FROZEN_EYE");
      let rows = iids.map((iid) => {
        const card = c?.cards[iid];
        const def = card ? bundle.cards.get(card.defId) : undefined;
        return {
          name: card ? cardName(bundle, card.defId, card.upgrades) : `#${iid}`,
          cost: card ? instCostLabel(card, liveInstCost(g, bundle, card)) : "?",
          type: def?.type ?? "?",
        };
      });
      // draw-pile order is hidden information - present it sorted, unless
      // Frozen Eye shows it for real. Compare UTF-16 code units, not
      // localeCompare: the collation order differs between Windows and Linux
      // (zh-CN vs en-US), which would make the same frame disagree by platform.
      if (top.pile === "draw" && !frozenEye) rows = rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const items: RawItem[] = rows.map((r) => ({ label: `${r.name} (${r.cost}) [${r.type}]`, action: null }));
      if (items.length === 0) items.push({ label: "(empty)", enabled: false, action: null });
      return { kind: "list", id: "pile", title: pileTitle(g, top.pile, iids.length), list: makeList(items, top.page, focusI) };
    }
    case "potions": {
      const items: RawItem[] = g.run.potions.map((id, slot) => {
        const def = id ? bundle.potions.get(id) : undefined;
        return {
          label: id ? potionName(bundle, id) + (def?.targeted ? "  (throws at a target)" : "") : "(empty slot)",
          sub: id ? potionText(id, sacredBark(g)) || null : null,
          enabled: id !== null,
          action: id !== null ? uiAct({ type: "openOverlay", overlay: { kind: "potionMenu", slot } }) : null,
        };
      });
      return {
        kind: "list",
        id: "potions",
        title: `药水 - ${g.run.potions.filter((p) => p !== null).length}/${g.run.potions.length}`,
        list: makeList(items, 0, focusI),
      };
    }
    case "powers": {
      const items: RawItem[] = powerActors(g).map((actor) => {
        const count = visiblePowers(g, bundle, actor).length;
        return {
          label: powerActorName(g, bundle, actor),
          sub: `${powerActorLine(g, actor)}  状态 ${count} 项`,
          action: uiAct({ type: "openOverlay", overlay: { kind: "powerList", actor, page: 0 } }),
        };
      });
      if (items.length === 0) items.push({ label: "(战斗中没有可查看的对象)", enabled: false, action: null });
      return { kind: "list", id: "powers", title: "状态效果 - 选择对象", list: makeList(items, top.page, focusI) };
    }
    case "powerList": {
      const here = actorStillHere(g, top.actor);
      const powers = here ? visiblePowers(g, bundle, top.actor) : [];
      const items: RawItem[] = powers.map((p) => ({
        label: `${powerName(bundle, p.id)}  (${p.amount})  [${POWER_KIND_ZH[powerKindOf(bundle, p.id)]}]`,
        action: uiAct({ type: "openOverlay", overlay: { kind: "powerDetail", actor: top.actor, powerId: p.id } }),
      }));
      if (items.length === 0) items.push({ label: here ? "(没有状态效果)" : "(对象已消失)", enabled: false, action: null });
      const who = powerActorName(g, bundle, top.actor);
      return { kind: "list", id: "powerList", title: `状态效果 - ${who} - ${powers.length} 项`, list: makeList(items, top.page, focusI) };
    }
    case "powerDetail": {
      const here = actorStillHere(g, top.actor);
      const p = here ? visiblePowers(g, bundle, top.actor).find((x) => x.id === top.powerId) : undefined;
      const name = toAscii(powerName(bundle, top.powerId));
      if (!p) {
        return {
          kind: "powerDetail",
          name,
          color: "#c9d0e0",
          type: "已消失",
          rules: [toAscii("(这个状态效果已经不在该对象身上)")],
          keywords: [],
        };
      }
      const kind = powerKindOf(bundle, top.powerId);
      const body = powerRuleLines(g, bundle, top.actor, p.id, p.amount);
      return {
        kind: "powerDetail",
        name,
        color: POWER_COLOR[kind]!,
        type: `${POWER_KIND_ZH[kind]} - ${p.amount} 层`,
        rules: body.rules,
        keywords: body.keywords,
      };
    }
    case "potionMenu": {
      const id = g.run.potions[top.slot];
      const def = id ? bundle.potions.get(id) : undefined;
      return {
        kind: "potionMenu",
        slot: top.slot,
        name: id ? toAscii(potionName(bundle, id)) : "(empty)",
        targeted: def?.targeted ?? false,
        text: id ? toAscii(potionText(id, sacredBark(g))) || null : null,
        // Smoke Bomb outside a non-boss fight is refused rather than burned
        blocked: def?.canUse && !def.canUse({ run: g.run, combat: g.combat }) ? "此处无法使用" : null,
      };
    }
    case "inspect": {
      const refs = inspectables(g, top.source, bundle);
      const count = refs.length;
      const index = Math.max(0, Math.min(count - 1, top.index));
      const ref = refs[index];
      if (!ref) {
        // the collection emptied under the overlay (last reward taken, last
        // potion drunk); show an honest placeholder rather than crashing
        return {
          kind: "inspect",
          source: top.source,
          chip: "卡牌",
          name: "(nothing here)",
          cost: null,
          color: TIP_COLOR.card,
          type: "",
          targeted: false,
          rules: [],
          keywords: [],
          alt: null,
          enter: null,
          index: 0,
          count: 0,
        };
      }
      return describeInspect(g, top.source, ref, index, count, bundle);
    }
  }
}

// --- targeting -----------------------------------------------------------------------

function buildTargeting(g: GameState, ui: UiState, bundle: ContentBundle): TargetingView | null {
  const t = ui.targeting;
  if (!t || !g.combat) return null;
  let what: string;
  if (t.kind === "card") {
    const iid = g.combat.player.piles.hand[t.handIdx];
    const card = iid !== undefined ? g.combat.cards[iid] : undefined;
    what = card ? cardName(bundle, card.defId, card.upgrades) : "这张牌";
  } else {
    const id = g.run.potions[t.slot];
    what = id ? potionName(bundle, id) : "这瓶药水";
  }
  let no = 0;
  // the card is aimed but not yet committed: price every candidate, so Vulnerable
  // and Weak are visible in the choice itself
  const iid = t.kind === "card" ? g.combat.player.piles.hand[t.handIdx] : undefined;
  const damageAt = (idx: number): number | null => {
    if (iid === undefined) return null;
    const pv = previewCardAt(g, bundle, iid, idx);
    return pv?.damage ?? null;
  };
  const targets = g.combat.monsters
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => !m.isDead && !m.isEscaped)
    .map(({ m, idx }) => ({
      key: keyFor(no++) ?? "?",
      name: toAscii(monsterName(bundle, m.id)),
      damage: damageAt(idx),
      action:
        t.kind === "card"
          ? cmd({ cmd: "playCard", handIdx: t.handIdx, target: idx })
          : cmd({ cmd: "usePotion", slot: t.slot, target: idx }),
    }));
  const raw = ui.focus && ui.focus.scope === "targeting" ? ui.focus.idx : 0;
  const focusIdx = targets.length > 0 ? Math.max(0, Math.min(raw, targets.length - 1)) : 0;
  return { prompt: toAscii(`为 ${what} 选择目标`), targets, focusIdx };
}

// --- focus + tooltip -------------------------------------------------------------
//
// The read-only hover/selection focus: Tab and the arrow keys move a pointer
// through the current mode's focusables; the bottom info panel explains the
// pointed-at thing; Enter activates it on menu-like screens. Enumeration
// order here mirrors the order the builders above emit - list screens use
// the absolute list index directly.

const TIP_COLOR = {
  card: "#c9d0e0",
  relic: "#ffe9a0",
  potion: "#6fce87",
  enemy: "#e06a7a",
  node: "#6fce87",
  choice: "#ffd75e",
  gold: "#ffe9a0",
} as const;

const TIP_KEYWORDS = new Set(["exhaust", "ethereal", "innate", "retain", "selfRetain"]);

const KEYWORD_ZH: Readonly<Record<string, string>> = {
  exhaust: "消耗",
  ethereal: "虚无",
  innate: "固有",
  retain: "保留",
  selfRetain: "保留",
};

function tipCard(bundle: ContentBundle, defId: string, upgrades: number, costLabel: string, metaExtra = ""): TooltipView {
  const def = bundle.cards.get(defId);
  const lines = cardRulesText(defId, upgrades)
    .split("\n")
    .filter((l) => l.trim().length > 0);
  const kws = (upgrades > 0 && def?.upgradeKeywords ? def.upgradeKeywords : (def?.keywords ?? []))
    .filter((k) => TIP_KEYWORDS.has(k))
    .map((k) => KEYWORD_ZH[k] ?? titleCase(k));
  const joined = lines.join(" ").toLowerCase();
  const missing = kws.filter((k) => !joined.includes(k.toLowerCase()));
  if (missing.length > 0) lines.push(missing.map((k) => `${k}.`).join(" "));
  return {
    chip: "卡牌",
    color: CARD_TYPE_ACCENTS[def?.type ?? ""] ?? TIP_COLOR.card,
    name: toAscii(`${cardName(bundle, defId, upgrades)} (${costLabel})`),
    meta: toAscii(
      `${TYPE_ZH[def?.type ?? ""] ?? "?"} - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}${cardTargetsEnemy(def) ? " - 以敌人为目标" : ""}${metaExtra}`,
    ),
    lines: lines.map(toAscii),
  };
}

function tipRelic(bundle: ContentBundle, defId: string, metaExtra = ""): TooltipView {
  const tier = bundle.relics.get(defId)?.tier ?? "?";
  return {
    chip: "遗物",
    color: TIP_COLOR.relic,
    name: toAscii(relicName(bundle, defId)),
    meta: toAscii(`遗物 - ${RARITY_ZH[tier] ?? tier}${metaExtra}`),
    lines: relicLines(defId),
  };
}

function tipPotion(bundle: ContentBundle, defId: string, doubled: boolean, metaExtra = ""): TooltipView {
  const def = bundle.potions.get(defId);
  return {
    chip: "药水",
    color: TIP_COLOR.potion,
    name: toAscii(potionName(bundle, defId)),
    meta: toAscii(`药水 - ${RARITY_ZH[def?.rarity ?? ""] ?? "?"}${def?.targeted ? " - 向目标投掷" : ""}${metaExtra}`),
    lines: potionLines(defId, doubled),
  };
}

const INTENT_SENTENCES: Record<string, string> = {
  buff: "意图增益自身",
  debuff: "意图削弱你",
  strongDebuff: "意图强力削弱你",
  sleep: "正在沉睡",
  stun: "处于眩晕",
  escape: "意图逃跑",
  magic: "正在施法",
  unknown: "意图未知",
  defend: "意图防御",
  defendBuff: "意图防御并增益",
  defendDebuff: "意图防御并削弱你",
};

/** "a", "a、b", "a、b 和 c" */
function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join("、")} 和 ${items[items.length - 1]!}`;
}

const PILE_ZH: Record<string, string> = {
  hand: "手牌",
  draw: "抽牌",
  discard: "弃牌",
  exhaust: "消耗",
};

function pileName(pile: string): string {
  return PILE_ZH[pile] ?? pile;
}

/** Full sentences for the INFO panel: everything the move is about to do. */
function intentSentence(bundle: ContentBundle, monsterId: string, info: IntentInfo | null): string {
  if (!info) return "意图未知。";
  const move = prettyMove(monsterId, info.moveId);
  const clauses: string[] = [];
  if (info.damage !== null) {
    const total = info.damage * info.hits;
    clauses.push(info.hits > 1 ? `攻击 ${info.damage} 点 ${info.hits} 次（合计 ${total}）` : `攻击 ${info.damage} 点`);
  }
  // Group by what happens to whom and share the verb, so a triple debuff reads
  // as one clause and Block joins whatever else the move gains.
  const named = (p: IntentPower): string => `${Math.abs(p.amount)} 层${powerName(bundle, p.powerId)}`;
  const bucket = (pred: (p: IntentPower) => boolean): string[] => info.powers.filter(pred).map(named);
  const apply = bucket((p) => p.target === "you" && p.amount > 0);
  const drain = bucket((p) => p.target === "you" && p.amount < 0);
  const gain = [...(info.block > 0 ? [`${info.block} 点格挡`] : []), ...bucket((p) => p.target === "self" && p.amount > 0)];
  const lose = bucket((p) => p.target === "self" && p.amount < 0);
  const ally = [...(info.allyBlock > 0 ? [`${info.allyBlock} 点格挡`] : []), ...bucket((p) => p.target === "ally")];
  if (apply.length > 0) clauses.push(`对你施加 ${listWords(apply)}`);
  if (drain.length > 0) clauses.push(`从你身上吸取 ${listWords(drain)}`);
  if (gain.length > 0) clauses.push(`获得 ${listWords(gain)}`);
  if (lose.length > 0) clauses.push(`失去 ${listWords(lose)}`);
  if (ally.length > 0) clauses.push(`给予友方 ${listWords(ally)}`);
  for (const c of info.cards) {
    const name = cardName(bundle, c.defId);
    clauses.push(`将 ${c.n} 张${name}放入你的${pileName(c.dest)}堆`);
  }
  if (info.heal > 0) clauses.push(`回复 ${info.heal} 点生命`);
  if (info.hpLoss > 0) clauses.push(`从你身上夺取 ${info.hpLoss} 点生命`);
  if (info.summons.length > 0) {
    const names = info.summons.map((id) => monsterName(bundle, id));
    clauses.push(`召唤 ${names.join(" 和 ")}`);
  }
  if (clauses.length === 0) return `${move}：${INTENT_SENTENCES[info.kind] ?? titleCase(info.kind)}。`;
  // a preview that stopped early says so rather than pretending to be the lot
  return `${move}：意图${listWords(clauses)}${info.partial ? "，还有它不会展示的后手" : ""}。`;
}

function tipEnemy(
  bundle: ContentBundle,
  m: { id: string; hp: number; maxHp: number; block: number; powers: { id: string; amount: number }[] },
  info: IntentInfo | null,
): TooltipView {
  const lines = [intentSentence(bundle, m.id, info)];
  for (const p of m.powers) {
    const name = powerName(bundle, p.id);
    const desc = powerText(p.id, p.amount);
    lines.push(desc.length > 0 ? `${name} ${p.amount}：${desc}` : `${name} ${p.amount}`);
  }
  return {
    chip: "敌人",
    color: TIP_COLOR.enemy,
    name: toAscii(monsterName(bundle, m.id)),
    meta: toAscii(`生命 ${m.hp}/${m.maxHp}${m.block > 0 ? ` - 格挡 ${m.block}` : ""}`),
    lines: lines.map(toAscii),
  };
}

const NODE_INFO: Record<string, [string, string]> = {
  monster: ["敌人", "标准战斗。胜利后获得金币并选择一张卡牌。"],
  elite: ["精英", "危险的战斗。除常规奖励外还会掉落一个遗物。"],
  shop: ["商人", "购买卡牌、遗物和药水，或花钱移除一张卡牌。"],
  rest: ["休息处", "休息回复 30% 最大生命，或锻造升级一张卡牌。"],
  treasure: ["宝藏", "一个装着免费遗物的宝箱。"],
  unknown: ["未知", "可能是事件、战斗、商店或宝藏。"],
  event: ["未知", "可能是事件、战斗、商店或宝藏。"],
  boss: ["首领", "本幕的首领。击败它才能继续向上。"],
};

function tipNode(kind: string, burning: boolean, key: string): TooltipView {
  const [name, desc] = NODE_INFO[kind] ?? [titleCase(kind), ""];
  return {
    chip: "节点",
    color: TIP_COLOR.node,
    name,
    meta: `按 [${key}] 前往`,
    lines: [burning ? `${desc} 这个节点正在燃烧，会掉落绿宝石钥匙。` : desc],
  };
}

function tipChoiceItem(list: ListView, idx: number, accent: string): TooltipView | null {
  const item = list.items.find((it) => it.i === idx);
  if (!item) return null;
  return {
    chip: "选项",
    color: accent,
    name: item.label,
    meta: item.note !== null ? `(${item.note})` : "",
    lines: item.sub !== null ? [item.sub] : [],
  };
}

interface FocusInfo {
  count: number;
  idx: number | null;
  tooltip: TooltipView | null;
  /** what [i] opens from this cursor position; omitted when the focused
   *  thing has no rules text of its own (an enemy, a map node, a button) */
  inspect?: { source: InspectSource; index: number } | null;
}

const NO_FOCUS: FocusInfo = { count: 0, idx: null, tooltip: null };

function menuFocus(ui: UiState, bundle: ContentBundle, screen: MenuView): FocusInfo {
  const count = menuFocusCount(screen.continueDesc !== null);
  const idx = screen.focusIdx;
  if (idx === null) return { count, idx: null, tooltip: null };
  if (idx < 4) {
    const ch = screen.characters[idx]!;
    const def = isCharacterId(ch.id) ? bundle.characters.get(ch.id) : undefined;
    const relicId = def?.startingRelic;
    const lines = [`初始遗物: ${ch.relic}。`];
    if (relicId !== undefined) {
      const t = relicText(relicId);
      if (t.length > 0) lines.push(t);
    }
    return {
      count,
      idx,
      tooltip: {
        chip: "英雄",
        color: CHARACTER_COLORS[ch.id] ?? "#54689a",
        name: ch.name,
        meta: `生命上限 ${ch.maxHp}`,
        lines,
      },
    };
  }
  if (idx === 4) {
    return {
      count,
      idx,
      tooltip: {
        chip: "选项",
        color: CHARACTER_COLORS[ui.character] ?? TIP_COLOR.choice,
        name: "开始攀登",
        meta: "",
        lines: ["用选定的英雄、进阶等级和种子开始一次新的攀登。"],
      },
    };
  }
  if (idx === screen.settingsIdx) {
    return {
      count,
      idx,
      tooltip: {
        chip: "选项",
        color: CHARACTER_COLORS[ui.character] ?? TIP_COLOR.choice,
        name: "设置",
        meta: "",
        lines: ["vim 键位，以及其他值得在局间保留的设置。"],
      },
    };
  }
  if (idx === screen.compendiumIdx) {
    return {
      count,
      idx,
      tooltip: {
        chip: "选项",
        color: CHARACTER_COLORS[ui.character] ?? TIP_COLOR.choice,
        name: "图鉴",
        meta: "",
        lines: ["浏览全部卡牌、药水、遗物与状态效果，规则均按无遗物基准显示。"],
      },
    };
  }
  return {
    count,
    idx,
    tooltip: {
      chip: "选项",
      color: CHARACTER_COLORS[ui.character] ?? TIP_COLOR.choice,
      name: "继续",
      meta: "",
      lines: [screen.continueDesc ?? ""],
    },
  };
}

// phrased the way the game phrases them
const STANCE_TIPS: Record<string, string> = {
  CALM: "平静。退出平静时获得 2 点能量。",
  WRATH: "愤怒。造成双倍伤害。受到双倍伤害。",
  DIVINITY: "神格。造成三倍伤害。回合结束时退出神格。",
};

function combatFocus(g: GameState, ui: UiState, bundle: ContentBundle, accent: string): FocusInfo {
  const c = g.combat;
  if (!c) return NO_FOCUS;
  const hand = c.player.piles.hand;
  const alive = c.monsters.map((m, i) => ({ m, i })).filter(({ m }) => !m.isDead && !m.isEscaped);
  const relics = g.run.relics;
  const potions = g.run.potions.map((id, slot) => ({ id, slot })).filter((p) => p.id !== null);
  const orbs = c.player.orbs.filter((o) => o != null);
  const stances = c.player.stance !== "NEUTRAL" ? 1 : 0;
  const count = hand.length + alive.length + relics.length + potions.length + orbs.length + stances;
  const raw = ui.focus && ui.focus.scope === "combat" ? ui.focus.idx : null;
  if (raw === null || count === 0) return { count, idx: null, tooltip: null };
  let k = Math.min(raw, count - 1);
  const idx = k;
  if (k < hand.length) {
    const card = c.cards[hand[k]!]!;
    return {
      count,
      idx,
      tooltip: tipCard(bundle, card.defId, card.upgrades, instCostLabel(card, liveInstCost(g, bundle, card))),
      inspect: inspectAt(g, { of: "hand" }, bundle, k),
    };
  }
  k -= hand.length;
  if (k < alive.length) {
    const { m, i } = alive[k]!;
    const info = getIntents(g, bundle)[i] ?? null;
    return { count, idx, tooltip: tipEnemy(bundle, m, info) };
  }
  k -= alive.length;
  if (k < relics.length) {
    const r = relics[k]!;
    return {
      count,
      idx,
      tooltip: tipRelic(bundle, r.defId, r.counter > 0 ? ` - counter ${r.counter}` : ""),
      inspect: inspectAt(g, { of: "relics" }, bundle, k),
    };
  }
  k -= relics.length;
  if (k < potions.length) {
    const p = potions[k]!;
    return {
      count,
      idx,
      tooltip: tipPotion(bundle, p.id!, sacredBark(g), ` - slot ${p.slot + 1}`),
      inspect: inspectAt(g, { of: "potions" }, bundle, p.slot),
    };
  }
  k -= potions.length;
  if (k < orbs.length) {
    const orb = orbs[k]!;
    const def = bundle.orbs.get(orb.id);
    const focus = playerFocus(c.player.powers);
    const val = orbDisplayValue(bundle, orb, focus);
    const lines: string[] = [];
    if (def) {
      lines.push(
        orb.id === "DARK"
          ? `Passive: grows each turn. Evoke: deal ${orb.amount} damage.`
          : `被动 ${val ?? def.passiveBase} - 激发 ${def.evokeBase}${def.usesFocus ? " (受集中影响)" : ""}。`,
      );
    }
    return {
      count,
      idx,
      tooltip: {
        chip: "充能球",
        color: accent,
        name: toAscii(orbName(bundle, orb.id)),
        meta: val !== null ? `value ${val}` : "",
        lines,
      },
    };
  }
  const st = c.player.stance;
  return {
    count,
    idx,
    tooltip: {
      chip: "姿态",
      color: stanceColor(st),
      name: toAscii(stanceName(bundle, st)),
      meta: "姿态",
      lines: [STANCE_TIPS[st] ?? ""],
    },
  };
}

function targetingFocus(g: GameState, bundle: ContentBundle, targeting: TargetingView): FocusInfo {
  const alive = g.combat
    ? g.combat.monsters.map((m, i) => ({ m, i })).filter(({ m }) => !m.isDead && !m.isEscaped)
    : [];
  const count = targeting.targets.length;
  if (count === 0) return NO_FOCUS;
  const idx = targeting.focusIdx;
  const t = alive[idx];
  if (!t) return { count, idx, tooltip: null };
  const info = g.combat ? (getIntents(g, bundle)[t.i] ?? null) : null;
  return { count, idx, tooltip: tipEnemy(bundle, t.m, info) };
}

function mapFocus(g: GameState, ui: UiState, screen: MapView): FocusInfo {
  const picks = screen.picks;
  const count = picks.length;
  const raw = ui.focus && ui.focus.scope === "map" ? ui.focus.idx : null;
  if (raw === null || count === 0) return { count, idx: null, tooltip: null };
  const idx = Math.min(raw, count - 1);
  const p = picks[idx]!;
  const node = p.y > screen.maxY ? null : g.run.map?.rows[p.y]?.[p.x];
  const kind = node ? node.kind : "boss";
  return { count, idx, tooltip: tipNode(kind, node?.burningElite ?? false, p.key) };
}

function choiceFocus(g: GameState, pending: PendingChoice, overlay: OverlayView, bundle: ContentBundle, accent: string): FocusInfo {
  if (overlay.kind !== "choice") return NO_FOCUS;
  const count = overlay.list.total;
  const idx = overlay.list.focusI;
  if (idx === null) return { count, idx: null, tooltip: null };
  const req = pending.request;
  if (req.kind === "option") {
    const tooltip = tipChoiceItem(overlay.list, idx, accent);
    // With no cursor, leave `inspect` omitted so the default opens the first
    // card. On a row that is not a card (Skip), null suppresses that fallback.
    if (!req.cardIds) return { count, idx, tooltip };
    return {
      count,
      idx,
      tooltip,
      inspect: req.cardIds[idx] != null ? inspectAt(g, { of: "choice" }, bundle, idx) : null,
    };
  }
  const iid = req.iids[idx];
  if (iid === undefined) return { count, idx, tooltip: null };
  const inspect = inspectAt(g, { of: "choice" }, bundle, idx);
  if (!g.combat) {
    const mc = g.run.deck[iid];
    if (!mc) return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
    const def = bundle.cards.get(mc.defId);
    return {
      count,
      idx,
      tooltip: tipCard(bundle, mc.defId, mc.upgrades, def ? masterCostLabel(masterCardCost(def, mc.upgrades)) : "?"),
      inspect,
    };
  }
  const card = g.combat.cards[iid];
  if (!card) return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
  return { count, idx, tooltip: tipCard(bundle, card.defId, card.upgrades, instCostLabel(card, liveInstCost(g, bundle, card))), inspect };
}

function overlayFocus(g: GameState, top: Overlay, overlay: OverlayView, bundle: ContentBundle, accent: string): FocusInfo {
  if (overlay.kind !== "list") return NO_FOCUS;
  const count = overlay.list.total;
  const idx = overlay.list.focusI;
  if (idx === null) return { count, idx: null, tooltip: null };
  switch (top.kind) {
    case "deck": {
      const mc = g.run.deck[idx];
      if (!mc) return { count, idx, tooltip: null };
      const def = bundle.cards.get(mc.defId);
      return {
        count,
        idx,
        tooltip: tipCard(bundle, mc.defId, mc.upgrades, def ? masterCostLabel(masterCardCost(def, mc.upgrades)) : "?"),
        inspect: inspectAt(g, { of: "deck" }, bundle, idx),
      };
    }
    case "relics": {
      const r = g.run.relics[idx];
      if (!r) return { count, idx, tooltip: null };
      return {
        count,
        idx,
        tooltip: tipRelic(bundle, r.defId, r.counter > 0 ? ` - counter ${r.counter}` : ""),
        inspect: inspectAt(g, { of: "relics" }, bundle, idx),
      };
    }
    case "pile": {
      const entries = pileEntries(g, top.pile);
      const e = entries[idx];
      if (!e) return { count, idx, tooltip: null };
      return {
        count,
        idx,
        tooltip: tipCard(bundle, e.card.defId, e.card.upgrades, instCostLabel(e.card, liveInstCost(g, bundle, e.card))),
        inspect: inspectAt(g, { of: "pile", pile: top.pile }, bundle, idx),
      };
    }
    case "potions": {
      const id = g.run.potions[idx];
      if (id == null) return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
      return {
        count,
        idx,
        tooltip: tipPotion(bundle, id, sacredBark(g)),
        inspect: inspectAt(g, { of: "potions" }, bundle, idx),
      };
    }
    case "settings":
      return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
    case "powers":
      return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
    case "powerList": {
      const powers = actorStillHere(g, top.actor) ? visiblePowers(g, bundle, top.actor) : [];
      const p = powers[idx];
      if (!p) return { count, idx, tooltip: tipChoiceItem(overlay.list, idx, accent) };
      const kind = powerKindOf(bundle, p.id);
      const body = powerRuleLines(g, bundle, top.actor, p.id, p.amount);
      return {
        count,
        idx,
        tooltip: {
          chip: "状态",
          color: POWER_COLOR[kind]!,
          name: toAscii(powerName(bundle, p.id)),
          meta: toAscii(`${POWER_KIND_ZH[kind]} - ${p.amount} 层`),
          lines: body.rules,
        },
      };
    }
    default:
      return NO_FOCUS;
  }
}

function listScreenFocus(
  g: GameState,
  room: RoomState,
  screen: { list: ListView; matchKeep?: EventMatchKeepView },
  bundle: ContentBundle,
  accent: string,
): FocusInfo {
  const count = screen.list.total;
  const idx = screen.list.focusI;
  if (idx === null) return { count, idx: null, tooltip: null };
  if (room.kind === "event" && screen.matchKeep) {
    const mk = screen.matchKeep;
    if (mk.phase === "claim" && idx === mk.promptI && mk.reward) {
      return {
        count,
        idx,
        tooltip: tipCard(bundle, mk.reward.defId, mk.reward.upgrades, mk.reward.cost),
      };
    }
    // Match and Keep has no generic Esc-to-clear hint; let INFO name the row
    // under the cursor the way it does on every other list screen.
    return { count, idx, tooltip: tipChoiceItem(screen.list, idx, accent) };
  }
  // richer than the inline squeeze for the typed rooms
  if (room.kind === "shop") {
    const shop = room.shop;
    let k = idx;
    const inShop = inspectAt(g, { of: "shop" }, bundle, idx);
    if (k < shop.cards.length) {
      const slot = shop.cards[k]!;
      const def = bundle.cards.get(slot.id);
      return {
        count,
        idx,
        tooltip: tipCard(bundle, slot.id, 0, def ? masterCostLabel(def.cost) : "?", ` - ${slot.price} 金`),
        inspect: inShop,
      };
    }
    k -= shop.cards.length;
    if (k < shop.relics.length) {
      const slot = shop.relics[k]!;
      return { count, idx, tooltip: tipRelic(bundle, slot.id, ` - ${slot.price} 金`), inspect: inShop };
    }
    k -= shop.relics.length;
    if (k < shop.potions.length) {
      const slot = shop.potions[k]!;
      return { count, idx, tooltip: tipPotion(bundle, slot.id, sacredBark(g), ` - ${slot.price} 金`), inspect: inShop };
    }
    return { count, idx, tooltip: tipChoiceItem(screen.list, idx, accent) };
  }
  if (room.kind === "rewards") {
    const e = room.entries[idx];
    if (e) {
      const inReward = inspectAt(g, { of: "reward" }, bundle, idx);
      if (e.kind === "card") {
        const def = bundle.cards.get(e.id);
        const up = e.upgraded ? 1 : 0;
        return {
          count,
          idx,
          tooltip: tipCard(bundle, e.id, up, def ? masterCostLabel(masterCardCost(def, up)) : "?"),
          inspect: inReward,
        };
      }
      if (e.kind === "relic" || e.kind === "bossRelic") {
        return { count, idx, tooltip: tipRelic(bundle, e.id), inspect: inReward };
      }
      if (e.kind === "potion") return { count, idx, tooltip: tipPotion(bundle, e.id, sacredBark(g)), inspect: inReward };
    }
    return { count, idx, tooltip: tipChoiceItem(screen.list, idx, accent) };
  }
  return { count, idx, tooltip: tipChoiceItem(screen.list, idx, accent) };
}

/** What [i] opens when no cursor is set: the first inspectable thing this
 *  place is showing, which is how combat's [i] has always behaved. */
function defaultInspect(g: GameState, mode: ViewMode, top: Overlay | undefined, bundle: ContentBundle): { source: InspectSource; index: number } | null {
  let source: InspectSource | null = null;
  if (mode === "overlay" && top) {
    if (top.kind === "deck") source = { of: "deck" };
    else if (top.kind === "relics") source = { of: "relics" };
    else if (top.kind === "potions") source = { of: "potions" };
    else if (top.kind === "pile") source = { of: "pile", pile: top.pile };
  } else if (mode === "choice") source = { of: "choice" };
  else if (mode === "combat") source = { of: "hand" };
  else if (mode === "shop") source = { of: "shop" };
  else if (mode === "rewards") source = { of: "reward" };
  if (source === null) return null;
  return inspectAt(g, source, bundle, null);
}

// --- hints ------------------------------------------------------------------------------

/** The verb Enter carries in the inspector, per collection. */
const INSPECT_CTA: Partial<Record<InspectSource["of"], string>> = {
  hand: "打出",
  reward: "拿取",
  shop: "买下",
  potions: "使用",
};

function hintFor(
  mode: ViewMode,
  view: {
    screen: ScreenView;
    overlay: OverlayView | null;
    inspect: { source: InspectSource } | null;
    vimKeys: boolean;
  },
): string {
  const insp = view.inspect !== null ? "  [i] 查看" : "";
  switch (mode) {
    case "menu": {
      const m = view.screen as MenuView;
      return `[1-4] 角色  [a/A] 进阶  [s] 种子  [n] 新游戏${m.continueDesc ? "  [c] 继续" : ""}  [t] 图鉴  [q] 退出`;
    }
    case "textInput":
      return "输入种子 - [Enter] 确认  [Esc] 取消";
    case "targeting":
      return "[1-9] 选择目标  [Esc] 取消";
    case "choice": {
      const o = view.overlay;
      if (o?.kind !== "choice") return "";
      const paging = o.list.pages > 1 ? "  [n/b] 翻页" : "";
      if (o.single) return `[1-9] 选择${paging}${insp}${o.canCancel ? "  [Esc] 取消" : ""}`;
      return `[1-0] 切换  [Enter] 确认${paging}${insp}${o.canCancel ? "  [Esc] 取消" : ""}`;
    }
    case "overlay": {
      const o = view.overlay;
      if (!o) return "";
      if (o.kind === "confirmQuit") return "[y] 退出  [n] 继续游戏";
      if (o.kind === "potionMenu") return "[Enter/u] 使用  [d] 丢弃  [Esc] 取消";
      if (o.kind === "powerDetail") return "[Esc] 返回";
      if (o.kind === "compendiumDetail") {
        return o.prev === null || o.next === null ? "[Esc] 返回" : "[上/下/左/右] 切换  [Esc] 返回";
      }
      if (o.kind === "inspect") {
        const verb = INSPECT_CTA[o.source.of];
        const cta = verb !== undefined && (o.source.of === "hand" || o.enter !== null) ? `[Enter] ${verb}  ` : "";
        const cycling = o.count > 1 ? "[上/下/左/右] 切换  " : "";
        return `${cta}${cycling}[Esc] 关闭`;
      }
      if (o.kind === "log") return "[Esc] 关闭";
      if (o.kind === "map") return "[上/下] 滚动  [Esc/m] 关闭";
      if (o.kind === "list" && o.id === "settings") return "[1/Enter] 切换  [Esc] 关闭";
      const paging = o.kind === "list" && o.list.pages > 1 ? "  [n/b] 翻页" : "";
      if (o.kind === "list" && o.id === "compendium") return "[1-0/Enter] 选择分类  [Esc] 关闭";
      if (o.kind === "list" && o.id === "compendiumList") {
        return `[1-0/Enter] 查看详情${paging}  [Esc] 返回`;
      }
      if (o.kind === "list" && o.id === "deck") return `[1-0] 选择${paging}${insp}  [Esc] 关闭`;
      if (o.kind === "list" && o.id === "potions") return `[1-9] 药水${paging}${insp}  [Esc] 关闭`;
      if (o.kind === "list" && o.id === "powers") return `[1-0] 选择对象${paging}  [Esc] 关闭`;
      if (o.kind === "list" && o.id === "powerList") return `[1-0] 查看详情${paging}  [Esc] 关闭`;
      return `${paging.trim().length > 0 ? paging.trim() + "  " : ""}${insp.trim().length > 0 ? insp.trim() + "  " : ""}[Esc] 关闭`;
    }
    case "combat":
      // [l] is a movement key under vim bindings, so the log wears [L] there
      return `[1-0/Enter] 打出  [e] 结束回合  [i] 查看  [s] 状态  [${view.vimKeys ? "L" : "l"}] 日志  [w/x/z] 牌堆  [d/r/p] 牌组  [m] 地图  [q] 退出`;
    case "map":
      return view.vimKeys
        ? "[h/l] 路径  [Enter] 前往  [j/k] 滚动  [1-9] 前往  [d/r/p] 牌组  [q] 退出"
        : "[<-/->] 路径  [Enter] 前往  [上/下] 滚动  [1-9] 前往  [d/r/p] 牌组  [q] 退出";
    case "neow":
      return "[1-4] 选择祝福  [d] 牌组  [r] 遗物  [q] 退出";
    case "rewards":
      return "[1-9] 取走  [i] 查看  [Enter] 继续  [d/r/p] 牌组  [m] 地图  [q] 退出";
    case "shop": {
      const s = view.screen as ShopView;
      const paging = s.list.pages > 1 ? "  [n/b] 翻页" : "";
      return `[1-0] 购买${paging}${insp}  [Enter] 离开  [d/r/p] 牌组/遗物/药水  [m] 地图  [q] 退出`;
    }
    case "rest":
    case "treasure":
    case "event": {
      const s = view.screen as SimpleListScreen;
      if (s.kind === "event" && s.matchKeep) {
        const mk = s.matchKeep;
        if (mk.phase === "claim") return "[1/Enter] 领取  [q] 退出";
        if (mk.phase === "continue") return "[1/Enter] 继续  [q] 退出";
        const digits = (s.list.focusI ?? mk.defaultFocus) < 10 ? "1-0" : "1-2";
        return `[方向键] 选择  [${digits}/Enter] 翻开  [d/r/p] 牌组  [q] 退出`;
      }
      const paging = s.list.pages > 1 ? "  [n/b] 翻页" : "";
      return `[1-9] 选择${paging}  [d/r/p] 牌组/遗物/药水  [m] 地图  [q] 退出`;
    }
    case "gameOver": {
      const s = view.screen as GameOverView;
      const paging = s.scorePages > 1 ? "  [n/b/方向键] 翻页" : "";
      return `[Tab] 选择  [1] 再来一局  [2] 主菜单${paging}  [q] 退出`;
    }
  }
}

// --- entry ---------------------------------------------------------------------------

export function buildView(game: GameState | null, ui: UiState, bundle: ContentBundle): View {
  // menu (no game or explicitly on the menu screen)
  const room = game?.run.room ?? null;
  if (ui.screen === "menu" || !game || !room) {
    // Settings and the compendium are the overlays that open without a run.
    // Every other kind needs a GameState, so the menu ignores them as before.
    const menuTop = ui.overlays[ui.overlays.length - 1];
    const overlayRaw = ui.focus && ui.focus.scope === "overlay" ? ui.focus.idx : null;
    const overlay =
      menuTop?.kind === "settings"
        ? buildSettingsOverlay(ui, overlayRaw)
        : menuTop && (menuTop.kind === "compendium" || menuTop.kind === "compendiumList" || menuTop.kind === "compendiumDetail")
          ? buildCompendiumOverlay(menuTop, overlayRaw, bundle)
          : null;
    const mode: ViewMode = overlay ? "overlay" : ui.seedEdit ? "textInput" : "menu";
    const menuRaw = mode === "menu" && ui.focus && ui.focus.scope === "menu" ? ui.focus.idx : null;
    const screen = buildMenu(ui, bundle, menuRaw);
    const accent = CHARACTER_COLORS[ui.character] ?? "#54689a";
    const focus: FocusInfo = overlay
      ? overlay.kind === "list"
        ? settingsFocus(overlay, accent)
        : NO_FOCUS
      : mode === "menu"
        ? menuFocus(ui, bundle, screen)
        : NO_FOCUS;
    return {
      mode,
      accent,
      header: null,
      screen,
      overlay,
      targeting: null,
      toast: ui.toast != null ? toAscii(ui.toast) : null,
      log: [],
      hint: hintFor(mode, { screen, overlay, inspect: null, vimKeys: ui.vimKeys }),
      tooltip: focus.tooltip,
      inspect: null,
      focusCount: focus.count,
      focusIdx: focus.idx,
      vimKeys: ui.vimKeys,
    };
  }

  // input precedence: overlay-top > pending choice > targeting > room kind
  // (mode is resolved FIRST so the focus cursor can flow into the builders -
  // the page auto-follows the cursor)
  const top = ui.overlays[ui.overlays.length - 1];
  let targeting: TargetingView | null = null;
  let mode: ViewMode;
  if (top) {
    mode = "overlay";
  } else if (game.pending) {
    mode = "choice";
  } else if (ui.targeting) {
    targeting = buildTargeting(game, ui, bundle);
    mode = targeting ? "targeting" : (room.kind as ViewMode);
  } else {
    mode = room.kind as ViewMode;
  }
  const rawFocus = ui.focus && ui.focus.scope === mode ? ui.focus.idx : null;
  const screenFocus = mode === room.kind ? rawFocus : null;

  const header = buildHeader(game, bundle);
  let screen: ScreenView;
  switch (room.kind) {
    case "neow":
      screen = buildNeow(room, ui.page, screenFocus);
      break;
    case "map":
      screen = buildMap(game, ui, bundle);
      break;
    case "combat":
      screen = buildCombat(game, ui, bundle, screenFocus);
      break;
    case "rewards":
      screen = buildRewards(game, room, ui.page, screenFocus, bundle);
      break;
    case "shop":
      screen = buildShop(game, room, ui.page, screenFocus, bundle);
      break;
    case "rest":
      screen = buildRest(game, room, ui.page, screenFocus, bundle);
      break;
    case "treasure":
      screen = buildTreasure(game, room, ui, ui.page, screenFocus, bundle);
      break;
    case "event":
      screen = buildEvent(game, room, ui.page, screenFocus, bundle);
      break;
    case "gameOver":
      screen = buildGameOver(game, room, ui.page, screenFocus, bundle);
      break;
  }

  let overlay: OverlayView | null = null;
  if (top) {
    overlay = buildOverlay(game, top, ui, rawFocus, bundle);
  } else if (game.pending) {
    overlay = buildChoiceOverlay(game, game.pending, ui, rawFocus, bundle);
  }

  // focus + tooltip for the active mode
  let focus: FocusInfo;
  if (mode === "overlay" && top && overlay) {
    focus = overlayFocus(game, top, overlay, bundle, header.accent);
  } else if (mode === "choice" && game.pending && overlay) {
    focus = choiceFocus(game, game.pending, overlay, bundle, header.accent);
  } else if (mode === "targeting" && targeting) {
    focus = targetingFocus(game, bundle, targeting);
  } else if (mode === "combat") {
    focus = combatFocus(game, ui, bundle, header.accent);
  } else if (mode === "map" && screen.kind === "map") {
    focus = mapFocus(game, ui, screen);
  } else if (screen.kind !== "map" && screen.kind !== "combat" && mode === room.kind) {
    focus = listScreenFocus(game, room, screen, bundle, header.accent);
  } else {
    focus = NO_FOCUS;
  }

  // the cursor's own target when it has one, else the first thing here.
  // An explicit null means this row has nothing to inspect (Skip), so do not
  // fall back to another card.
  const inspect = focus.inspect !== undefined ? focus.inspect : defaultInspect(game, mode, top, bundle);

  return {
    mode,
    accent: header.accent,
    header,
    screen,
    overlay,
    targeting,
    toast: ui.toast != null ? toAscii(ui.toast) : null,
    log: ui.log.slice(-8).map((l) => toAscii(l.text)),
    hint: hintFor(mode, { screen, overlay, inspect, vimKeys: ui.vimKeys }),
    tooltip: focus.tooltip,
    inspect,
    focusCount: focus.count,
    focusIdx: focus.idx,
    vimKeys: ui.vimKeys,
  };
}
