// Pure run-UI logic: seed handling, save validation, map-pick legality, and
// all display-text resolution (Neow options, rewards, glyphs, loot diffs).
// Salvaged from the web UI (src/ui/runlogic.ts) with the storage-key constants
// and the URL seed parser dropped - everything here is headlessly
// unit-testable (tests/cli/); the rendering half lives in src/cli/render/.

import type { GameState } from "../../engine/game";
import type {
  RunState,
  MapNode,
  NeowBonus,
  NeowDrawback,
  RewardEntry,
  MasterCard,
  ChestSize,
} from "../../engine/run/runState";
import type { ContentBundle, CardDef, EffectCtx } from "../../engine/content/defs";
import type { OrbInstance, PowerInstance } from "../../engine/combat/combatState";
import { restHealAmount } from "../../engine/run/rest";
import { MAP_HEIGHT } from "../../engine/run/mapGen";
import { buildEventScreen } from "../../engine/run/eventRuntime";
import { cardRulesText } from "./cardtext";
import { RngRegistry } from "../../engine/core/rngRegistry";
import { ActionQueue } from "../../engine/core/queue";
import {
  CARD_ZH,
  RELIC_ZH,
  POTION_ZH,
  POWER_ZH,
  MONSTER_ZH,
  EVENT_ZH,
  CHARACTER_ZH,
  ORB_ZH,
  STANCE_ZH,
  MOVE_ZH,
} from "./zh-names";

// --- seeds -------------------------------------------------------------------

export const PRESET_SEEDS = ["SPIRE", "IRONCLAD", "NEOW", "SLAYTHE", "JAWWORM", "MERCHANT"];

/** Tap-to-cycle: next preset (a custom seed cycles back into the presets). */
export function cycleSeed(current: string): string {
  const i = PRESET_SEEDS.indexOf(current);
  return PRESET_SEEDS[(i + 1) % PRESET_SEEDS.length]!;
}

/** Fresh seed for "new run" from a game-over screen: FOO -> FOO-2 -> FOO-3. */
export function bumpSeed(seed: string): string {
  const m = /^(.*)-(\d+)$/.exec(seed);
  if (m) return `${m[1]}-${Number.parseInt(m[2]!, 10) + 1}`;
  return `${seed}-2`;
}

/** The seed text to show and carry forward. Runs remember what the player
 *  typed; older saves only stored the canonical base-35 form. */
export function seedLabel(g: Pick<GameState, "seed" | "seedInput">): string {
  return typeof g.seedInput === "string" && g.seedInput.length > 0 ? g.seedInput : g.seed;
}

/** Default seed: one English content word (spaces to underscores) plus today's
 *  month-day, e.g. "Burning_Blood_1211". The clock and the dice stay outside
 *  the engine: the caller passes both, so tests can pin the seed exactly. */
export function wordSeed(names: readonly string[], now: Date, roll: () => number): string {
  const day = `${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const pool = names.filter((n) => /^[A-Za-z][A-Za-z' ]*$/.test(n) && n.length >= 3 && n.length <= 16);
  const pick = pool.length > 0 ? pool[Math.floor(roll() * pool.length)]! : "SPIRE";
  return `${pick.trim().replace(/\s+/g, "_")}_${day}`;
}

// --- save validation -----------------------------------------------------------

/** Structural check on a parsed save. Returns the state or null.
 *  (The caller still try/catches the first render, as boot() always did.) */
export function validateSavedRun(parsed: unknown): GameState | null {
  if (typeof parsed !== "object" || parsed === null) return null;
  const s = parsed as Partial<GameState>;
  if (s.version !== 1 || typeof s.seed !== "string" || !s.rng) return null;
  const run = s.run;
  if (!run || typeof run !== "object") return null;
  if (!Array.isArray(run.deck) || !Array.isArray(run.potions)) return null;
  if (!run.room || typeof run.room.kind !== "string") return null;
  if (typeof run.hp !== "number" || typeof run.floor !== "number") return null;
  return s as GameState;
}

// --- characters + ascension (menu) --------------------------------------------------

export const CHARACTER_IDS = ["IRONCLAD", "SILENT", "DEFECT", "WATCHER"] as const;
export type UICharacterId = (typeof CHARACTER_IDS)[number];

export function isCharacterId(v: unknown): v is UICharacterId {
  return typeof v === "string" && (CHARACTER_IDS as readonly string[]).includes(v);
}

/** Accent color per character (card borders, selection highlights). */
export const CHARACTER_COLORS: Record<string, string> = {
  IRONCLAD: "#c25454",
  SILENT: "#6fce87",
  DEFECT: "#5f9ad0",
  WATCHER: "#b98ad6",
};

/** Accent color per card color (name highlights on card boxes). */
/**
 * Card accents by TYPE, not by class color: red attacks, green skills, blue
 * powers. The class color is the same for every card in your deck, so it never
 * told you anything; the type is what you read a hand for.
 */
/**
 * Map node accents by room kind, so a glance at the act reads as a route:
 * green rest, blue shop, gold treasure, red elites (bolder than a plain enemy),
 * purple unknown. Keyed by the node GLYPH the map view emits.
 */
export const MAP_NODE_ACCENTS: Record<string, string> = {
  M: "#e88a8a", // enemy
  E: "#e06a7a", // elite
  $: "#5f9ad0", // merchant
  R: "#6fce87", // rest
  T: "#ffe9a0", // treasure
  "?": "#b98ad6", // unknown
  B: "#e06a7a", // boss
};

export const CARD_TYPE_ACCENTS: Record<string, string> = {
  attack: "#c25454",
  skill: "#6fce87",
  power: "#5f9ad0",
  status: "#8f9aad",
  curse: "#9a7ab8",
};

export interface CharacterSummary {
  id: UICharacterId;
  name: string;
  maxHp: number;
  relic: string;
}

export function characterSummary(bundle: ContentBundle, id: UICharacterId): CharacterSummary {
  const def = bundle.characters.get(id);
  if (!def) return { id, name: CHARACTER_ZH[id] ?? titleCase(id), maxHp: 0, relic: "?" };
  return { id, name: CHARACTER_ZH[id] ?? def.name, maxHp: def.maxHp, relic: relicName(bundle, def.startingRelic) };
}

export const MAX_ASCENSION = 20;

/** Parse + clamp a stored/derived ascension level to 0..20. */
export function clampAscension(v: unknown): number {
  const n = typeof v === "string" ? Number.parseInt(v, 10) : typeof v === "number" ? v : 0;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_ASCENSION, Math.trunc(n)));
}

/** One-line description per ascension level (cumulative with all below it). */
export const ASCENSION_LABELS: readonly string[] = [
  "标准攀登",
  "精英敌人出现得更频繁",
  "普通敌人造成更多伤害",
  "精英敌人造成更多伤害",
  "首领造成更多伤害",
  "首领战后恢复更少",
  "开局时处于受伤状态",
  "普通敌人拥有更多生命",
  "精英敌人拥有更多生命",
  "首领拥有更多生命",
  "开局时获得进阶之灾",
  "开局时少一个药水栏位",
  "升级后的卡牌出现得更少",
  "首领掉落更少金币",
  "最大生命值降低",
  "不利的事件概率",
  "商店价格更高",
  "普通敌人的招式更致命",
  "精英敌人的招式更致命",
  "首领的招式更致命",
  "在第三幕末尾面对两个首领",
];

export function ascensionLabel(level: number): string {
  return ASCENSION_LABELS[clampAscension(level)]!;
}

// --- generic display helpers -----------------------------------------------------

export function titleCase(id: string): string {
  return id
    .toLowerCase()
    .split("_")
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function cardName(bundle: ContentBundle, id: string, upgrades = 0): string {
  return (CARD_ZH[id] ?? bundle.cards.get(id)?.name ?? titleCase(id)) + (upgrades > 0 ? "+" : "");
}

/** Enemy move name: the id tail ("JAW_WORM_CHOMP" -> "CHOMP"), translated. */
export function moveName(tail: string): string {
  return MOVE_ZH[tail] ?? titleCase(tail);
}

export function relicName(bundle: ContentBundle, id: string): string {
  return RELIC_ZH[id] ?? bundle.relics.get(id)?.name ?? titleCase(id);
}

export function potionName(bundle: ContentBundle, id: string): string {
  return POTION_ZH[id] ?? bundle.potions.get(id)?.name ?? titleCase(id);
}

export function powerName(bundle: ContentBundle, id: string): string {
  return POWER_ZH[id] ?? bundle.powers.get(id)?.name ?? titleCase(id);
}

export function monsterName(bundle: ContentBundle, id: string): string {
  return MONSTER_ZH[id] ?? bundle.monsters.get(id)?.name ?? titleCase(id);
}

export function characterName(bundle: ContentBundle, id: string): string {
  return CHARACTER_ZH[id] ?? bundle.characters.get(id)?.name ?? titleCase(id);
}

export function eventTitle(bundle: ContentBundle, eventId: string | null): string {
  if (eventId === null) return "空荡的走廊";
  const direct = EVENT_ZH[eventId];
  if (direct) return direct;
  // content effect reasons use camelCase ids ("event:livingWall"); the tables
  // and the bundle key events by their uppercase id ("LIVING_WALL").
  const normalized = eventId.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
  return EVENT_ZH[normalized] ?? bundle.events.get(eventId)?.name ?? titleCase(eventId);
}

// --- master-deck cards ----------------------------------------------------------

/** Printed cost of a master card at its upgrade level (-1 = X, -2 = unplayable). */
export function masterCardCost(def: CardDef, upgrades: number): number {
  if (upgrades > 0 && def.upgradeValues.cost !== undefined) return def.upgradeValues.cost;
  return def.cost;
}

export function costText(cost: number): string {
  if (cost === -1) return "X";
  if (cost === -2) return "-";
  return String(cost);
}

/** Mirror of the engine's canSmith (rest.ts) over a master card. */
export function canSmithMaster(bundle: ContentBundle, mc: MasterCard): boolean {
  const def = bundle.cards.get(mc.defId);
  if (!def) return false;
  if (def.type === "curse" || def.type === "status") return false;
  return mc.upgrades === 0 || def.keywords.includes("multiUpgrade");
}

export function smithableDeckIndices(run: RunState, bundle: ContentBundle): number[] {
  return run.deck.map((_, i) => i).filter((i) => canSmithMaster(bundle, run.deck[i]!));
}

// --- Neow ------------------------------------------------------------------------

const NEOW_BONUS_TEXT: Record<NeowBonus, string> = {
  THREE_CARDS: "从三张卡牌中选择一张",
  ONE_RANDOM_RARE_CARD: "获得一张随机稀有卡牌",
  REMOVE_CARD: "从牌组中移除一张卡牌",
  UPGRADE_CARD: "升级一张卡牌",
  TRANSFORM_CARD: "转换一张卡牌",
  RANDOM_COLORLESS: "从三张无色卡牌中选择一张",
  THREE_SMALL_POTIONS: "获得三瓶随机药水",
  RANDOM_COMMON_RELIC: "获得一个随机普通遗物",
  TEN_PERCENT_HP_BONUS: "获得 10% 最大生命",
  THREE_ENEMY_KILL: "涅奥的哀叹：前三场战斗开始时敌人只有 1 点生命",
  HUNDRED_GOLD: "获得 100 金币",
  RANDOM_COLORLESS_2: "从三张稀有无色卡牌中选择一张",
  REMOVE_TWO: "从牌组中移除两张卡牌",
  ONE_RARE_RELIC: "获得一个随机稀有遗物",
  THREE_RARE_CARDS: "从三张稀有卡牌中选择一张",
  TWO_FIFTY_GOLD: "获得 250 金币",
  TRANSFORM_TWO_CARDS: "转换两张卡牌",
  TWENTY_PERCENT_HP_BONUS: "获得 20% 最大生命",
  BOSS_RELIC: "用你的初始遗物换取一个随机首领遗物",
};

const NEOW_DRAWBACK_TEXT: Record<NeowDrawback, string> = {
  NONE: "",
  TEN_PERCENT_HP_LOSS: "失去 10% 最大生命",
  NO_GOLD: "失去所有金币",
  CURSE: "获得一个诅咒",
  PERCENT_DAMAGE: "受到伤害（当前生命的 30%）",
  LOSE_STARTER_RELIC: "失去你的初始遗物",
};

export function neowBonusText(bonus: NeowBonus): string {
  return NEOW_BONUS_TEXT[bonus] ?? titleCase(bonus);
}

export function neowDrawbackText(drawback: NeowDrawback): string {
  return NEOW_DRAWBACK_TEXT[drawback] ?? titleCase(drawback);
}

// --- map -----------------------------------------------------------------------

export interface MapPick {
  x: number;
  y: number;
}

/** y of the boss door (row above the top rest row). */
export const BOSS_DOOR_Y = MAP_HEIGHT;

/** Legal next map nodes, mirroring runFlow's mapPick validation. Only
 *  meaningful while run.room.kind === "map". */
export function legalMapPicks(run: RunState): MapPick[] {
  const map = run.map;
  if (!map) return [];
  if (run.position === null) {
    const out: MapPick[] = [];
    map.rows[0]?.forEach((node, x) => {
      if (node && node.edges.length > 0) out.push({ x, y: 0 });
    });
    return out;
  }
  const [px, py] = run.position;
  if (py >= MAP_HEIGHT - 1) return [{ x: 3, y: BOSS_DOOR_Y }];
  const node = map.rows[py]?.[px];
  const picks: MapPick[] = (node?.edges ?? []).map((ex) => ({ x: ex, y: py + 1 }));
  // WING_BOOTS: ignore paths, so every reachable room in this column above the
  // adjacent row is a legal pick while the counter lasts.
  const boots = run.relics.find((r) => r.defId === "WING_BOOTS");
  if (boots && boots.counter > 0) {
    for (let y = py + 2; y < MAP_HEIGHT; y++) {
      if (map.rows[y]?.[px]) picks.push({ x: px, y });
    }
  }
  return picks;
}

const MAP_GLYPHS: Record<MapNode["kind"], string> = {
  monster: "M",
  elite: "E",
  shop: "$",
  rest: "R",
  treasure: "T",
  unknown: "?",
  event: "?",
  boss: "B",
  neow: "N",
};

export function mapGlyph(kind: MapNode["kind"]): string {
  return MAP_GLYPHS[kind] ?? "?";
}

// --- events -------------------------------------------------------------------------

export interface EventOptionView {
  label: string;
  enabled: boolean;
}

export interface EventScreenView {
  summary: string;
  options: EventOptionView[];
  matchKeep?: EventMatchKeepView;
}

export interface EventMatchKeepRewardView {
  defId: string;
  upgrades: number;
  name: string;
  cost: string;
  type: string;
  rules: string[];
}

/** The memory game's own screen state: which phase the room is in, where the
 *  cursor defaults, and (while claiming) the face-up card as a view-only box. */
export interface EventMatchKeepView {
  phase: "flip" | "claim" | "continue";
  defaultFocus: number;
  remaining: number;
  promptI: number;
  reward: EventMatchKeepRewardView | null;
}

/** Read-only EffectCtx over live state (mirrors tests/fuzz/realRun.test.ts):
 *  EventDef.build()/enabled() are pure - no rng consumption, no writes. */
function readonlyEventCtx(state: GameState, bundle: ContentBundle): EffectCtx {
  const registry = RngRegistry.fromState(state.rng);
  return {
    run: state.run,
    combat: state.combat,
    queue: new ActionQueue(),
    bundle,
    rt: { pending: null, currentItem: null, combatOver: null },
    rng: (st) => registry.get(st),
    asc: state.run.ascension,
    emit: () => {},
    requestChoice: () => {},
  };
}

/** Render-ready view of the current event screen, or null for stub rooms
 *  (unknown / exhausted event ids keep the historical "leave" behavior). */
export function buildEventView(state: GameState, bundle: ContentBundle): EventScreenView | null {
  if (state.run.room?.kind !== "event") return null;
  const ctx = readonlyEventCtx(state, bundle);
  const screen = buildEventScreen(ctx);
  if (!screen) return null;
  let matchKeep: EventMatchKeepView | undefined;
  if (screen.matchKeep) {
    const mk = screen.matchKeep;
    let reward: EventMatchKeepRewardView | null = null;
    if (mk.reward) {
      const def = bundle.cards.get(mk.reward.defId);
      reward = {
        defId: mk.reward.defId,
        upgrades: mk.reward.upgrades,
        name: cardName(bundle, mk.reward.defId, mk.reward.upgrades),
        cost: def ? costText(masterCardCost(def, mk.reward.upgrades)) : "?",
        type: def?.type ?? "",
        rules: cardRulesText(mk.reward.defId, mk.reward.upgrades)
          .split("\n")
          .filter((line) => line.trim().length > 0),
      };
    }
    matchKeep = {
      phase: mk.phase,
      defaultFocus: mk.defaultFocus,
      remaining: mk.remaining,
      promptI: 12,
      reward,
    };
  }
  return {
    summary: screen.summary,
    options: screen.options.map((o) => ({ label: o.label, enabled: o.enabled(ctx) })),
    ...(matchKeep ? { matchKeep } : {}),
  };
}

// --- stances / mantra / orbs (combat readouts) -----------------------------------------

/** Badge color per stance (task spec: Calm blue / Wrath red / Divinity gold). */
export const STANCE_COLORS: Record<string, string> = {
  CALM: "#7db8f0",
  WRATH: "#e06a7a",
  DIVINITY: "#ffd75e",
};

export function stanceColor(id: string): string {
  return STANCE_COLORS[id] ?? "#d9a0ff";
}

export const ORB_COLORS: Record<string, string> = {
  LIGHTNING: "#ffd75e",
  FROST: "#7de3e8",
  DARK: "#b48ae0",
  PLASMA: "#f0f2f8",
};

export function orbColor(id: string): string {
  return ORB_COLORS[id] ?? "#9aa3b8";
}

/** Player FOCUS power amount (0 when absent). */
export function playerFocus(powers: PowerInstance[]): number {
  return powers.find((p) => p.id === "FOCUS")?.amount ?? 0;
}

/** Number shown inside an orb circle: Lightning/Frost passive (Focus applied,
 *  floored at 0 like the engine's orbValue), Dark's stored evoke total,
 *  Plasma's flat passive. Null when the orb def is unknown. */
export function orbDisplayValue(bundle: ContentBundle, orb: OrbInstance, focus: number): number | null {
  if (orb.id === "DARK") return orb.amount;
  const def = bundle.orbs.get(orb.id);
  if (!def) return null;
  if (!def.usesFocus) return def.passiveBase;
  return Math.max(0, def.passiveBase + focus);
}

export function orbName(bundle: ContentBundle, id: string): string {
  return ORB_ZH[id] ?? bundle.orbs.get(id)?.name ?? titleCase(id);
}

export function stanceName(bundle: ContentBundle, id: string): string {
  return STANCE_ZH[id] ?? bundle.stances?.get(id)?.name ?? titleCase(id);
}

// --- rest ------------------------------------------------------------------------

/** Actual HP a rest would restore right now (30% of max, capped by missing). */
export function restHealPreview(run: RunState): number {
  return Math.min(run.maxHp - run.hp, restHealAmount(run.maxHp));
}

/** Recall (take the Ruby Key) is offered while the site is unused and the key
 *  is not yet owned. */
export function canRecall(run: RunState, used: boolean): boolean {
  return !used && !run.keys.ruby;
}

// --- rewards ---------------------------------------------------------------------

export function rewardLabel(e: RewardEntry, bundle: ContentBundle): string {
  switch (e.kind) {
    case "gold":
      return `${e.amount} 金币`;
    case "potion":
      return potionName(bundle, e.id);
    case "relic":
      return relicName(bundle, e.id);
    case "emeraldKey":
      return "绿宝石钥匙";
    case "card":
      return cardName(bundle, e.id, e.upgraded ? 1 : 0);
    case "bossRelic":
      return relicName(bundle, e.id);
  }
}

/** Why a reward can't be taken right now (null = takeable). */
export function rewardBlocked(e: RewardEntry, run: RunState): string | null {
  if (e.taken) return "已领取";
  if (e.kind === "potion" && !run.potions.includes(null)) return "药水栏已满";
  return null;
}

/** Advisory shown beside a reward that is takeable but will not do anything -
 *  Ectoplasm zeroes every gold gain, so the row would otherwise just vanish. */
export function rewardAdvisory(e: RewardEntry, run: RunState): string | null {
  if (e.kind === "gold" && run.relics.some((r) => r.defId === "ECTOPLASM")) return "无法获得金币 - 灵质";
  return null;
}

/** Rewards flow layout: singles in order, card/bossRelic entries grouped. */
export type RewardRow =
  | { type: "single"; idx: number; entry: RewardEntry }
  | { type: "group"; kind: "card" | "bossRelic"; items: { idx: number; entry: RewardEntry }[] };

export function rewardRows(entries: RewardEntry[]): RewardRow[] {
  const rows: RewardRow[] = [];
  const groups = new Map<number, Extract<RewardRow, { type: "group" }>>();
  entries.forEach((entry, idx) => {
    if (entry.kind === "card" || entry.kind === "bossRelic") {
      let g = groups.get(entry.group);
      if (!g) {
        g = { type: "group", kind: entry.kind, items: [] };
        groups.set(entry.group, g);
        rows.push(g);
      }
      g.items.push({ idx, entry });
    } else {
      rows.push({ type: "single", idx, entry });
    }
  });
  return rows;
}

// --- treasure ---------------------------------------------------------------------

const CHEST_TITLES: Record<ChestSize, string> = {
  small: "小宝箱",
  medium: "中宝箱",
  large: "大宝箱",
};

export function chestTitle(size: ChestSize): string {
  return CHEST_TITLES[size] ?? `${titleCase(size)} Chest`;
}

/** Human summary of what an openChest/takeSapphireKey advance produced,
 *  computed as a before/after diff of run state. */
export function chestLootSummary(before: GameState, after: GameState, bundle: ContentBundle): string {
  const parts: string[] = [];
  const gold = after.run.gold - before.run.gold;
  if (gold > 0) parts.push(`${gold} 金币`);
  for (const r of after.run.relics.slice(before.run.relics.length)) {
    parts.push(relicName(bundle, r.defId));
  }
  if (!before.run.keys.sapphire && after.run.keys.sapphire) parts.push("蓝宝石钥匙");
  if (parts.length === 0) return "宝箱是空的。";
  return `获得：${parts.join("、")}`;
}

// --- game over -----------------------------------------------------------------------

/** Banner headline: act-4 victory (the Heart) reads differently from the
 *  act-3 door victory. */
export function gameOverTitle(victory: boolean, act: number): string {
  if (!victory) return "败北";
  return act >= 4 ? "心脏陨落" : "胜利";
}

export function gameOverSubtitle(victory: boolean, act: number): string {
  if (!victory) return "尖塔会留下它夺走的一切。";
  return act >= 4 ? "腐化之心静止不动。攀登结束了。" : "你穿过大门，把尖塔抛在身后。";
}

// --- pending choices ----------------------------------------------------------------

/** Friendly title for a pending-choice reason ("neow:remove" etc). */
export function describeChoiceReason(reason: string): string {
  switch (reason) {
    case "neow:remove":
      return "选择要移除的卡牌";
    case "neow:upgrade":
      return "选择要升级的卡牌";
    case "neow:transform":
      return "选择要转换的卡牌";
    case "relic:remove":
      return "选择要移除的卡牌";
    case "relic:transform":
      return "选择要转换的卡牌，然后升级";
    case "relic:duplicate":
      return "选择要复制的卡牌";
    case "rest:toke":
      return "选择要移除的卡牌";
    // the bottles, in the relic's own words ("choose an Attack card")
    case "relic:bottle:attack":
      return "选择一张攻击牌";
    case "relic:bottle:skill":
      return "选择一张技能牌";
    case "relic:bottle:power":
      return "选择一张能力牌";
    // Nilry's Codex: "choose 1 of 3 cards to shuffle into your draw pile"
    case "nilrys":
      return "选择一张牌洗入抽牌堆";
    case "Discovery: choose a card to add to your hand":
      return "发现：选择一张牌加入手牌";
    case "Foreign Influence: choose an Attack to add to your hand":
      return "外来影响：选择一张攻击牌加入手牌";
    case "Wish: choose one":
      return "许愿：选择一项";
    default:
      // Internal ids belong in the engine, never in a choice title. A new
      // producer without a wording here still gets a readable fallback.
      if (/^(?:relic|rest|neow):/.test(reason)) return "选择一张牌";
      return reason;
  }
}

// --- shop ----------------------------------------------------------------------------

export function canAfford(gold: number, price: number): boolean {
  return gold >= price;
}
