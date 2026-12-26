简体中文 | [English](HANDOVER.en.md)

# Slay the CLI 中文版 交接文档

这份文档给接手的人（或智能体）用：项目是什么、怎么跑、汉化怎么改、
网页版怎么发布，以及目前最要紧的一批未完成实现。仓库根的 `AGENTS.md`
和 `CLAUDE.md` 是上游原作者的规则书，仍然适用；本文只补充这个 fork 改了什么、
还差什么。

## 1. 项目概况

- 上游：`slay-the-cli`（Slay the Spire 的终端复刻，mechanically exact）。
- 本 fork 做的事：
  1. 全量汉化（界面、卡牌、遗物、药水、能力、怪物、事件、关键词），译名对照官方简中。
  2. 浏览器版：同一套游戏代码跑在 xterm.js 上，静态站点可直接玩。
  3. 亮/暗主题切换（白底为默认），选择会被记住。
  4. 存档导出/导入（网页工具栏），与终端版存档格式相同。
- 版本：`package.json` 的 `version`（当前 `0.12.10`）是唯一版本号，标题页和
  README 会打印它。汉化与网页版属于玩家可见改动，bump 按 `AGENTS.md` 第 9 节走。
- 技术栈：Bun + TypeScript，`dependencies` 保持为空（零运行时依赖），
  devDependency 用于类型检查、Node 启动入口（`tsx`）与浏览器版打包（xterm.js）。

### 三层结构

| 目录 | 职责 | 约束 |
| --- | --- | --- |
| `src/engine` | 纯确定性核心：战斗、地图、奖励、run 状态 | 无 DOM、无 Bun/Node API、无时钟、随机只走种子 RNG |
| `src/content` | 内容包：卡牌/遗物/药水/能力/怪物/事件 | 数值以 `data/corpus/*.json` 为准，不许拍脑袋 |
| `src/cli` | TUI：`render/ input/ state/ text/` 纯函数，终端侧由 `term/ io/ app.ts main.ts` 接触操作系统 | 帧可快照测试 |
| `src/cli/web` | 浏览器入口：xterm.js 终端、localStorage 存档、工具栏 | 复用上面全部，不加游戏逻辑 |
| `tools/` | 构建与生成脚本 | 产物不手改 |

## 2. 运行与构建

终端版：

```sh
bun src/cli/main.ts        # 直接跑（需要真终端，pty 不算）
bun test                   # 全量测试，约 20 秒；通过情况以命令输出为准
bun run fixtures           # 重生成 tests/cli/fixtures/*.txt（改过 UI 才需要）
bun run shots              # 重生成 docs/shots/*.svg（改过 UI 才需要）
```

网页版：

```sh
bun run web                # 打包到 dist-web/（需要 Bun）
bun run web:serve          # 本地预览 http://127.0.0.1:3030
PORT=3040 bun run web:serve              # Linux/macOS 换端口
$env:PORT=3040; bun run web:serve        # Windows PowerShell 换端口
```

本机提示：Bun 装在 `D:\workspace\TEMP\bunbin\node_modules\bun\bin\bun.exe`
（TEMP 会定期清空，丢失后在 TEMP 目录 `npm i bun` 重装即可）。

## 3. 汉化实现

中文不是在渲染器里逐条硬编码，而是集中在四张表里，显示时统一解析：

| 文件 | 内容 | 规模 |
| --- | --- | --- |
| `src/cli/text/zh-names.ts` | 卡牌/遗物/药水/能力/怪物/事件/角色/充能球/姿态的名称 | 约 1000 条 |
| `src/cli/text/zh-data.ts` | 卡牌与遗物的描述句、药水、能力说明等 | 约 1000 行 |
| `src/cli/text/zh-event.ts` | 事件标题、描述、选项 | 51 个事件 |
| `src/cli/text/zhtext.ts` | 解析器：查表 → 去修饰 → 标点与空格处理 | 核心逻辑 |

`zhtext.ts` 的解析规则（改表前先读一遍）：

1. 原名查表（卡名/遗物名/药水名/能力名/怪物名），查不到原样保留。
2. 译文里的 `$X` 表示"这是游戏名/关键词"，输出时去掉 `$`。
3. 汉字与数字之间的多余空格会清理，英文单词两侧保留空格。
4. `@BE/@GE/@PE/@RE` 等能量标记转成 `[E]`；`{{C|...}}` 之类模板会拆掉。
5. 关键词（虚弱、易伤、虚弱、力量、敏捷、中毒、脆弱等）在 `KEYWORD_ZH` 里映射。
6. 事件正文和选项中动态拼接的卡牌、遗物、药水名会按整词替换成中文；
   待选牌选项通过 `ChoiceRequest` 的 `cardIds` 把每项对应的牌交给详情查看器。

官方译名对照来源：社区中文本地化库 `slay-the-spire-zht-localization`
的 `localization/zhs/` 目录（`cards.json`、`relics.json`、`potions.json`、
`powers.json`、`monsters.json`、`events.json`、`keywords.json`、`ui.json`）。
这批数据原先解压在 `D:\workspace\TEMP\sts-zh\zht\`，TEMP 会清空，需要时从
上游仓库重新拉取。

改译名的正确流程：

1. 只动 `zh-names.ts` / `zh-data.ts` / `zh-event.ts`，不要碰渲染器。
2. 数字必须与英文原文一致（例如 +5 不能写成 +1），只允许换措辞。
3. `bun test`，然后 `bun run fixtures` 看有没有意外 diff。
4. 中文占两格宽，宽度函数在 `src/cli/term/ansi.ts`：
   `charWidth`（单个码点）、`strWidth`（纯文本）、`visibleWidth`（去掉 ANSI
   后）、`clipWidth`（按列裁剪）。如果界面出现折行错位，多半是某个字符没被
   `isWide` 认成两格。

## 4. 网页版与部署

- 构建：`bun run web` 产出 `dist-web/index.html`、`dist-web/chunk-*.js`、
  `dist-web/chunk-*.css` 和 `.map`。
- 发布：把 `dist-web/` 下的文件（`.map` 可以不带）拷进 `docs/web/` 并提交；
  GitHub 仓库的 Pages 源是 `main` 分支的 `docs/` 目录，访问仓库 Pages 地址
  就是游戏。旧 `chunk-*.js` 要删掉，否则页面可能仍是旧代码（浏览器会缓存
  文件名里的哈希）。
- Cloudflare：同一份 `dist-web/` 也可以直接拖到 Cloudflare Pages / Vercel。
  Cloudflare Workers 的构建命令留空、输出目录填 `dist-web`；本项目曾用它
  部署过在线版，仓库根目录的 `wrangler.*` 若存在以它为准。
- 存档：localStorage 键 `slay-the-cli:save`、`slay-the-cli:save.bak`、
  `slay-the-cli:prefs`；工具栏「导出存档 / 导入存档」走
  `src/cli/web/saves.ts`，导出格式与终端版 `~/.slay-the-cli/save.json` 相同。
- 端口坑：Windows 上 Hyper-V/WinNAT 会保留整段端口（例如 `3011-3110`），
  非管理员进程绑不上且报 `EADDRINUSE` 但没人监听。用
  `netsh interface ipv4 show excludedportrange protocol=tcp` 查，换一个保留段
  外的端口（如 3030、3000、4000、8080）。
- 图标：Windows 可执行文件与网页 favicon 统一用旋转 180 度的官方 Slay the
  Spire 图标，避免与官方作品混淆。原始文件取自 Steam 官方 CDN（appid 646570
  的 `clienticon`：
  `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/646570/825fd1d1d886ee62f7265d5a88c63b82423623a7.ico`，
  原始 SHA-256 `0F18BCD6D19C2F8CDDDCC07D0D0B4D4194658B1A7811952FCBB2AAE0365AE30C`）。
  `assets/icon.ico` 是它逐尺寸整体旋转 180 度的版本：XOR 像素与 AND 掩码都
  精确翻转，透明通道、DIB 头、目录项与顺序不变，仍是 16/24/32/48/64/128/256
  七个尺寸；旋转后 SHA-256
  `55E25E9A76F395115C2C39D54013DB2BAB57E4AC504ACCE38785D9E3AEA9B9B3`。
  `tools/build-web.ts` 把它原样拷成 `dist-web/favicon.ico`，发布时随
  `docs/web/` 上线。旧的程序化图标生成器 `tools/gen-icon.ts` 已删除，
  `bun run icon` 脚本一并移除，不要再加回来覆盖这份图标。版权归
  Mega Crit Games LLC，仅作标识使用，详见 `docs/LEGAL.md`。
- Windows 图标资源修复：Bun 1.3.14 的 `--windows-icon` 会把 RT_ICON 写全，但
  RT_GROUP_ICON 写错（默认组 IDI_MYICON 只列最小的 16x16，完整组里
  128/256 的 bytesInRes 被截成 16 位），结果资源管理器与小图标提取只拿到
  被拉伸的 16x16。`tools/fix-windows-icon.ts` 在编译后原地修正组内
  bytesInRes 并把不完整的组重定向到完整组的数据；`tools/build.ts`（本地
  `bun run build`）与 `.github/workflows/release.yml` 的 Windows 构建都走
  它。升级 Bun 后若该问题已修复，工具对合法资源是幂等的；若日志报错则在
  发版前拦下。

## 5. 测试与验证

```sh
bun test                   # 全量；跑完再看 exit code
bun tests/cli/gen-fixtures.ts   # 只重生成 fixtures
bun run fuzz               # 引擎改动后跑
```

- UI 有改动时，`fixtures` 的 diff 要像看截图一样逐行读，意外变化就是 bug。
- 宽度自检：`bun tests/cli/gen-fixtures.ts` 会打印每帧的
  `width-violations`（行宽是否恰好等于 cols），必须是 0。
- 这个 fork 已经放开了上游"ASCII only"的硬约束：界面允许中文，
  但要求每行显示宽度仍严格等于终端列数（中文按两格计）。

### 结算、官方计分与计时

- 计分实现在 `src/engine/run/scoring.ts`，只读状态，列出原版实际可颁发的全部奖项
  （基础进度、各项遗物与卡组、生命、金币、房间条件，以及进阶倍率与碎心者）。
  原版永不颁发的 Alchemist、Cheater、Minimalist、On My Own Terms 不显示。
  计分口径取自原版 `GameOverScreen.calcScore/checkScoreBonus` 等反编译源码；
  计数器保存在 `run.score`（`RunScoreState`），随存档保存，旧存档缺少时按零回退。
- 计时只算实际对局时间：菜单和退出后不计；顶栏与结算画面以 `hh:mm:ss` 显示，
  每秒写入存档。`src/cli/app.ts` 通过可注入的 `Clock` 驱动，
  `tests/cli/playTime.test.ts` 用假时钟验证暂停、续玩与不足一秒的收尾。
- 结算画面 `src/cli/render/gameOver.ts` 显示标题、用时、已得加分项的两列表格
  （每页 12 项，最后一行不足两项时左对齐）、居中总分和底部固定的
  两个等宽、等高的动作框：“再来一局”下写“同样的英雄，下一个种子”，
  “主菜单”下写“返回主菜单”。多页时用 `n/b` 或方向键翻页，`Tab`、`1/2`
  与 `Enter` 始终对应底部两个动作。

### 牌堆移动、费用显示与相关遗物修复

- 手牌、选牌、检视和牌堆浮层的费用改用 `effectiveCost`，与引擎实际扣费一致。
  Corruption（腐化）让技能牌显示为 0 费，并且 0 能量时也可打出。
- Pain（疼痛）改由 `CardDef.onOtherCardPlayed` 驱动：它在手时，每打出一张别的牌
  就失去 1 点生命；通过 Hologram 等方式进入手牌后立即生效，离开手牌后立即失效。
  原先以隐藏能力模拟的做法已删除。
- 满手时：Seek、Secret Technique、Secret Weapon 和 Violence 的溢出牌进入弃牌堆；
  Hologram 与 Exhume 不移动牌。Seek 和 Violence 保持原版的随机取牌。
  Exhume 手牌已满时不打开选择；在手牌不满时，经腐化降为 0 费的技能仍可正常取回。
- Setup 和 Forethought 只让基础费用大于 0 的牌获得 `freeToPlayOnce`。
  Recycle 对 X 费牌返还当前能量；Scrape 保留当回合 0 费或免费的抽到牌；
  All for One 只取基础 0 费或免费的牌，不取仅因腐化降为 0 费的技能。
- Omniscience（全知）先打出并消耗选中的原牌，再用 `purgeOnUse` 复制牌打第二次；
  敌人目标在每段自动出牌真正结算时重新随机。Mayhem 自动打出的顶牌不再被错误消耗，
  Havoc 仍会消耗；Meditate 自动取回整叠弃牌前先按原版标记 Retain。
- Orrery（星系仪）的拾取回调从嵌套的 `hooks` 移到顶层 `onEquip`，拾取后奖励页
  返回时保留原来的商店状态。

## 6. 14 件遗物接线（已完成）

2026-12-14 全量审计发现 14 件遗物的 `hooks` 是空的，或者在引擎层根本没有
按 id 接线。当天分四批（A/B/C/D）全部接线并逐批提交。下表保留作为索引，
英文效果列是当时的审计记录，落实现以代码和 `data/corpus` 为准。

| 优先级 | 遗物 id | 中文名 | 官方效果 | 位置 |
| --- | --- | --- | --- | --- |
| A1 | FROZEN_EGG | 冰冻蛋 | 加能力牌时自动升级 | `src/content/relics/uncommon.ts:393` |
| A1 | MOLTEN_EGG | 熔火蛋 | 加攻击牌时自动升级 | `src/content/relics/uncommon.ts:414` |
| A1 | TOXIC_EGG | 剧毒蛋 | 加技能牌时自动升级 | `src/content/relics/uncommon.ts:459` |
| A2 | THE_BOOT | 发条靴 | 4 点以下未格挡伤害提到 5 | `src/content/relics/common.ts:436` |
| A3 | BLACK_STAR | 黑星 | 精英多掉 1 件遗物 | `src/content/relics/boss.ts:322` |
| A4 | LIZARD_TAIL | 蜥蜴尾巴 | 死亡时回复到 50% 最大生命（一次） | `src/content/relics/rare.ts:227` |
| B1 | CAULDRON | 大锅 | 拾取时随机获得 5 瓶药水 | `src/content/relics/shop.ts:205` |
| B2 | DOLLYS_MIRROR | 多利之镜 | 拾取时复制 1 张牌 | `src/content/relics/shop.ts:213` |
| B3 | SINGING_BOWL | 颂钵 | 加牌时可选择换 +2 最大生命 | `src/content/relics/uncommon.ts:442` |
| C1 | MEDICAL_KIT | 医药箱 | 不可用的状态牌可以打出 | `src/content/relics/shop.ts:75` |
| C2 | BLUE_CANDLE | 蓝蜡烛 | 不可用的诅咒牌可以打出 | `src/content/relics/uncommon.ts:41` |
| C3 | HAND_DRILL | 手钻 | 击破敌人格挡时施加 2 层易伤 | `src/content/relics/shop.ts:66` |
| D1 | FROZEN_EYE | 冻结之眼 | 查看抽牌堆时按真实顺序显示 | `src/content/relics/shop.ts:57`（部分：UI 未接线） |
| D2 | NLOTHS_HUNGRY_FACE | 恩洛斯的饥饿的脸 | 下个非 Boss 宝箱为空 | `src/content/relics/event.ts:184`（部分：机制待定，注释 NV-LIMIT） |

### 实现建议（按批）

以下为落地时的实现路径记录，均已实现并测试（见各批提交）。

**第一批 A（影响最大，引擎层）**

- 三蛋：在 `src/content/events/lib.ts` 的 `obtainCard()`（所有加牌路径的统一
  入口）里，根据卡的 `type`（power/attack/skill）检查对应蛋，若持有则把
  `upgrades` 至少提到 1；已升级的牌不重复升级。改完跑
  `tests/content/relics.test.ts`，补三条断言（加一张对应类型的牌后 `upgrades` 变 1）。
- THE_BOOT：`src/engine/combat/damageCalc.ts:38` 已有 `atDamageFinalGive`
  折叠点（注释就写着 The Boot），只需在 `common.ts:436` 的遗物 def 上挂
  `hooks: { atDamageFinalGive: (ctx, d) => (d > 0 && d <= 4 ? 5 : d) }`，
  并确认只作用于玩家打出的攻击伤害。补测试：基础伤害 3 的牌打到无格挡敌人
  扣 5。
- BLACK_STAR：`src/engine/run/rewards.ts` 精英奖励生成段（`rollRoomRewards` /
  `buildCombatRewards` 附近）里，`hasRelic(run, "BLACK_STAR")` 时多 push
  一个 `{ kind: "relic", ... }` 条目。补测试：带黑星打精英，奖励里遗物数量 +1。
- LIZARD_TAIL：`src/engine/combat/interpreter.ts` 的玩家死亡结算处，死亡前
  若 `hasRelic(run, "LIZARD_TAIL")` 且未消耗，把 `player.hp` 设为
  `ceil(maxHp / 2)` 并把遗物标记为已消耗（`counter` 或从遗物表移除），
  不进入 gameOver。补测试：带尾巴受伤致死，血量回到一半且还活着。

**第二批 B（拾取即生效，复用 `src/content/relics/pickup.ts` 的模式）**

- CAULDRON：新增 `cauldronPickup`，用 `pickupRewards(ctx)` 拿奖励屏，再
  `for (i < 5) entries.push({ kind: "potion", id: returnRandomPotion(ctx), taken: false })`，
  挂到 def 的 `onEquip`。注意 `returnRandomPotion` 在持有 Sozu 时返回 null，
  要过滤掉。
- DOLLYS_MIRROR：复用 `requestPickupChoice`（`pile: "custom"`、全牌组索引、
  `count: 1`），resume 里 `obtainCard(ctx, pickedId, upgrades)` 复制一张同 id
  同升级的牌。
- SINGING_BOWL：`obtainCard` 里若持有颂钵，先 `requestChoice`（接受这张牌 /
  换取 +2 最大生命），resume 决定是加牌还是 `playerGainMaxHp(2)`；注意
  resume 后不能再次触发颂钵（加个 flag）。

**第三批 C（战斗层放行与事件）**

- MEDICAL_KIT / BLUE_CANDLE：在 `src/engine/combat/` 的 `canPlayCard`
  判定里，持有对应遗物时允许打出 `status` / `curse` 牌（费用照常，0 费）。
  注意 State 牌打出后是否消耗要按官方（消耗）。
- HAND_DRILL：引擎目前没有"格挡被打空"事件。最小改动：在伤害结算
  （`damageCalc.ts` 或 `interpreter.ts` 扣格挡处）记录 `blockBefore > 0 &&
  blockAfter === 0`，然后 `applyPower(target, "VULNERABLE", 2)`（遵循
  `powerRuntime` 的 applyPower veto 路径）。补测试：击破格挡后敌人有 2 层易伤。

**第四批 D（UI / 机制待定）**

- FROZEN_EYE：`src/cli/` 里查看抽牌堆的界面（`view.ts`）改为按数组真实顺序
  显示，而不是打乱；持有冻结之眼时标题或提示要说明。
- NLOTHS_HUNGRY_FACE：先查 `sts_lightspeed` 的 `GameContext` 宝箱逻辑，
  确认是"一次性触发还是每个宝箱都触发"、"触发后是否移除遗物"，再按注释
  里的 NV-LIMIT 落实现。

## 7. 一次改动的完整闭环

1. 读 `AGENTS.md` 对应章节，确认改动是否违反既有决定。
2. 改代码；涉及数字必须查 `data/corpus/*.json`。
3. `bun test`（必须全绿）。
4. 改了 UI 再跑 `bun run fixtures`，逐行读 diff；必要时 `bun run shots`。
5. 玩家可见改动：bump `package.json` 版本，重新生成 fixtures/shots。
6. 提交（信息用英文短句、祈使句，例如 `Wire the egg upgrades into the obtain path`），
   推送 `git push origin main`。
7. 网页版：`bun run web`，把 `dist-web/` 的产物拷进 `docs/web/`（删旧 chunk），
   再提交一次（或与源码同提交）。
8. 备份：`git bundle create D:\workspace\TEMP\sts-zh\backup-<时间>.bundle --all`。

## 8. 仓库与已知陷阱

- 远端：`https://github.com/DarkCrown0131/Slay-the-CLI-zh.git`，分支 `main`。
  本机直连 GitHub 443 不通，推送前需要开本机代理（历史配置见
  `git config --get http.proxy`）；直连会 `Connection was reset`。
- 提交历史里 `91a87fe` 是上游基线（无 git 历史的 zip 安装），此后才是本 fork
  的改动。
- PowerShell 陷阱：`Get-Content` 默认按 GBK 解码 UTF-8 文件会显示乱码，但文件
  本身没问题；用 `node -e "readFileSync(...,'utf8')"` 复核。写文件同理：用
  edit/write 工具或 node，不要用 PowerShell here-string 写中文（历史上被写成
  了乱码）。
- `bun.exe` 不在全局 PATH；脚本里用绝对路径，或临时把
  `D:\workspace\TEMP\bun\node_modules\@oven\bun-windows-x64\bin` 加进 PATH。
- Windows 端口保留段见第 4 节。
