<p align="center">
  <img src="docs/shots/banner.svg" alt="Slay-the-CLI-zh - Slay the CLI 中文版" width="100%">
</p>

<p align="center">
  <b>简体中文</b>
  &nbsp;|&nbsp;
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://darkcrown0131.github.io/Slay-the-CLI-zh/"><b>在线游玩</b></a>
  &nbsp;|&nbsp;
  <a href="https://github.com/DarkCrown0131/Slay-the-CLI-zh/releases/latest"><b>下载终端版</b></a>
  &nbsp;|&nbsp;
  <a href="docs/CONTROLS.md">操作说明</a>
  &nbsp;|&nbsp;
  <a href="docs/INSTALL.md">安装指南</a>
  &nbsp;|&nbsp;
  <a href="docs/CONTRIBUTING.md">参与开发</a>
</p>

<p align="center">
  <a href="https://darkcrown0131.github.io/Slay-the-CLI-zh/"><img alt="在线试玩" src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-GitHub%20Pages-d9a441?style=flat-square&labelColor=12121b"></a>
  <img alt="version" src="https://img.shields.io/github/package-json/v/DarkCrown0131/Slay-the-CLI-zh?style=flat-square&label=version&labelColor=12121b&color=e06a7a">
  <img alt="TypeScript, strict" src="https://img.shields.io/badge/TypeScript-strict-9fb8e8?style=flat-square&logo=typescript&logoColor=9fb8e8&labelColor=12121b">
  <img alt="zero runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-ff8c3a?style=flat-square&labelColor=12121b">
  <img alt="ascension 0 to 20" src="https://img.shields.io/badge/ascension-0--20-ff8c3a?style=flat-square&labelColor=12121b">
</p>

<p align="center">
  <img alt="370 cards" src="https://img.shields.io/badge/cards-370-e06a7a?style=flat-square&labelColor=12121b">
  <img alt="181 relics" src="https://img.shields.io/badge/relics-181-ffd75e?style=flat-square&labelColor=12121b">
  <img alt="42 potions" src="https://img.shields.io/badge/potions-42-6fce87?style=flat-square&labelColor=12121b">
  <img alt="65 monsters" src="https://img.shields.io/badge/monsters-65-b98ad6?style=flat-square&labelColor=12121b">
  <img alt="51 events" src="https://img.shields.io/badge/events-51-9fb8e8?style=flat-square&labelColor=12121b">
</p>

**Slay-the-CLI-zh**（Slay the CLI 中文版）是《杀戮尖塔》(Slay the Spire, V2.3.4) 的终端复刻
[slay-the-cli](https://github.com/anthonykrivonos/slay-the-cli) 的中文改造版。
它把整座高塔搬进了命令行：四名角色、370 张卡牌、181 件遗物、42 瓶药水、
65 种敌人、51 个事件，进阶 0 到 20，四幕流程与腐化之心。机制与数值以原版为准，
数据来自经过审计的语料库而不是记忆。纯 TypeScript、零运行时依赖、随机只走
种子；界面用等宽字体和 ANSI 配色在终端里绘制，也可以直接在浏览器中打开。

## 这个版本有什么不同

- **完整简体中文界面。** 界面、卡牌、遗物、药水、能力、敌人、事件与关键词
  全部采用官方简体中文译名。译文集中在 `src/cli/text/` 下的对照表里，由同一个
  解析器统一处理，不散落在渲染器中。
- **浏览器版，打开即玩。** 同一套引擎、渲染与输入代码跑在 xterm.js 上，只是把
  终端端口换成了网页端口。默认浅色主题，适合在屏幕上久看；随时可以在设置里
  切回深色，选择会被记住。
- **终端版与网页版同源。** 两者共享全部游戏逻辑。网页存档保存在浏览器的
  localStorage 中，工具栏支持导出与导入，格式与终端版的 `save.json` 相同。
- **下载即玩的终端二进制。** Windows、Linux、macOS 都有单文件构建，内嵌 Bun
  运行时，不需要另装任何东西，可以离线游玩。
- **状态看得见。** 战斗中按 `s` 逐层查看我方与每个敌人的状态效果、层数，以及
  受遗物修正后的真实数值；检视任意卡牌、遗物或药水时，关键词会就地解释。
- **主菜单图鉴。** 主菜单按 `t` 按类别翻阅全部卡牌、遗物、药水与状态效果；
  在详情页用方向键切换同分类的相邻条目，首尾循环；可升级的卡牌并排展示原版与
  升级版，效果说明采用无遗物基准并保留 `X` 等变量。
- **结算与计时。** 顶栏显示本局已用时间，游戏结束后列出全部已得加分项并给出
  总分；加分项较多时自动分页，再来一局或返回主菜单始终固定在底部。

## 开始游玩

### 在线版（无需安装）

打开 **[Slay the CLI 中文版在线版](https://darkcrown0131.github.io/Slay-the-CLI-zh/)**。
推荐使用桌面浏览器并配合键盘；页面上方的工具栏提供「导出存档」「导入存档」
「下载终端版」和「反馈问题」。网页版由本仓库 `docs/web/` 中的静态产物直接发布，
也可以用同一份产物自行部署，细节见 [浏览器版说明](docs/WEB.md)。

### 终端版（下载即玩）

到 [Releases](https://github.com/DarkCrown0131/Slay-the-CLI-zh/releases/latest) 下载
最新构建：

| 平台 | 文件 | 用法 |
| --- | --- | --- |
| Windows x64 | `slay-the-cli-windows-x64.zip` | 解压后在 Windows Terminal 中运行其中的 `.exe`。未签名，SmartScreen 可能给出提示 |
| Linux x64 / arm64 | `slay-the-cli-linux-x64.gz` / `slay-the-cli-linux-arm64.gz` | `gunzip` 后 `chmod +x` 再运行 |
| macOS x64 / arm64 | `slay-the-cli-darwin-x64.gz` / `slay-the-cli-darwin-arm64.gz` | 同上；被隔离的下载先执行 `xattr -d com.apple.quarantine <解压出的文件>` |

Linux 与 macOS 也可以用一行脚本安装到 `~/.slay-the-cli/app/dist/slay`：

```sh
curl -fsSL https://raw.githubusercontent.com/DarkCrown0131/Slay-the-CLI-zh/main/install.sh | sh
```

终端版需要真正的交互式终端，最小尺寸 80x24；在 Windows 上请使用 Windows
Terminal 或 PowerShell 7。单文件二进制可离线运行，升级方式是重新运行安装脚本
或下载新版；`slay --update` 只适用于从 git 检出的安装。

### 从源码运行

```sh
git clone https://github.com/DarkCrown0131/Slay-the-CLI-zh.git
cd Slay-the-CLI-zh
bun install
bun src/cli/main.ts
```

需要 [Bun](https://bun.sh) 或 Node 18+：没有 Bun 时用 `npm install` 加
`npm start` 即可，pnpm 与 yarn 也可以。项目没有运行时依赖，不要直接运行
`node src/cli/main.ts`（Node 无法解析这套无扩展名的 TypeScript 导入，应使用
`npm start`）。

更多内容见 **[安装指南](docs/INSTALL.md)**：各包管理器的用法、把 `slay` 加入
`PATH`、命令行参数与环境变量、后台更新检查和故障排查。

## 操作速览

| 按键 | 作用 |
| --- | --- |
| `1`-`0` | 选择编号对应的卡牌、奖励、商品或路线 |
| `Enter` / `Esc` | 激活当前高亮项 / 清除光标或返回上一层 |
| 方向键、`Tab` / `Shift-Tab` | 移动光标 |
| `e` | 结束回合 |
| `i` | 检视光标所指的卡牌、遗物或药水；`j` / `k` 连续翻阅，`Enter` 直接使用 |
| `s` | 战斗中打开状态查看器；主菜单中编辑种子 |
| `t` | 主菜单中打开图鉴 |
| `d` / `r` / `p` | 牌组 / 遗物 / 药水 |
| `w` / `x` / `z` | 抽牌堆 / 弃牌堆 / 消耗堆 |
| `m` / `l` | 查看路线图 / 战斗日志 |
| `S` | 设置：主题、Vim 键位 |
| `q` / `Ctrl+C` | 退出；运行中按 `q` 会先确认 |

每个界面底部都会显示当时真正可用的按键提示，所以不必背表格。

**战斗状态查看器。** 战斗中按 `s` 进入三层视图：先选我方角色或存活敌人，再选
它身上的状态效果，最后看到该效果的完整规则。说明按你当前的层数动态填充，遗物
修正也会如实反映（例如纸蛙让敌人受到的易伤变成 75%）。数字键、`Enter` 和方向
键用于选择，`n` / `b` 翻页，`Esc` 逐层返回。

**自适应布局。** 最小 80x24 时各界面收成紧凑的一行行；120x36 以上会展开卡牌
框、敌人面板与字符肖像，132x45 时五名敌人也各有完整肖像。运行中调整窗口不会
破版。默认浅色主题；按 `S` 可切到深色或开启 Vim 键位（`hjkl` 移动，默认关闭）。
`--no-color` 或 `NO_COLOR=1` 会关闭颜色。

完整的键位表、Vim 键位细节、布局、战斗信息读法与存档位置见
**[操作与界面](docs/CONTROLS.md)**。

## 截图

这里的每一张图都不是效果图：它们是渲染器对真实快照夹具的输出，由
`tools/gen-readme-shots.ts` 绘制成 SVG，因此不会和游戏界面脱节。

**主菜单。** 四名角色、进阶与种子控制、图鉴与设置入口，以及铁甲战士的字符肖像。

![主菜单：四名角色卡片、进阶与种子设置、图鉴与设置入口、铁甲战士的字符肖像](docs/shots/menu.svg)

**战斗。** 上方是敌人意图，中间是手牌与战斗信息，每一只生物都按自身立绘的平均
色着色。

![战斗：铁甲战士对阵两只虱虫，手牌以卡牌框显示](docs/shots/combat.svg)

**路线图。** 路线随进度滚动，记住走过的节点，并为每个图标给出图例。

![第一幕地图：燃烧精英、图例与可达路线](docs/shots/map.svg)

商店、设置、检视面板，以及同一场战斗在 80x24 与 132x45 下的样子，都在
[操作与界面](docs/CONTROLS.md)里。

## 文档

| 文档 | 内容 |
| --- | --- |
| **[安装指南](docs/INSTALL.md)** | 包管理器、各平台 `PATH`、单文件安装、更新、参数与环境变量、故障排查 |
| **[操作与界面](docs/CONTROLS.md)** | 全部按键、Vim 键位、状态查看器、图鉴、自适应布局、战斗信息、存档与配色 |
| **[浏览器版](docs/WEB.md)** | 构建与本地预览、静态部署、localStorage 存档、端口与终端尺寸 |
| **[参与贡献](docs/CONTRIBUTING.md)** | 开发环境、脚本、目录结构、提交与发布规则 |
| **[交接文档](docs/HANDOVER.md)** | 这个 fork 的改动、汉化实现方式、网页构建发布流程与已知陷阱 |
| **[法律声明](docs/LEGAL.md)** | 非官方同人项目、包含与不包含的内容、图标版权与无担保声明 |

开发时请先读仓库根的 [AGENTS.md](AGENTS.md)，那里写着数据来源、架构边界和
已经定下的设计决定。

## 开发与验证

代码遵守上游的严格分层，边界由测试而不是自觉来保证：

| 目录 | 职责 |
| --- | --- |
| `src/engine` | 纯确定性核心：RNG、动作队列、伤害结算。不碰 DOM、Bun/Node API 或时钟，随机只来自种子 |
| `src/content` | 内容包：卡牌、遗物、药水、能力、敌人、事件。数值以 `data/corpus/*.json` 为准 |
| `src/cli` | 终端界面。`render/ input/ state/ text/` 是可用快照测试的纯函数，终端侧只有 `term/ io/ app.ts main.ts` 接触系统 |
| `src/cli/web` | 浏览器外壳：xterm.js 终端与 localStorage 存档，不加游戏逻辑 |
| `data/corpus` | 经审计的事实数据，由 `tests/`、`tools/` 与 `src/cli/text/` 的文案表读取，不被引擎导入 |
| `tools` | 构建、生成器与审计工具 |

```sh
bun test            # 全量测试
bun run fuzz        # 长程战斗模糊测试，改引擎或 run 层后运行
bun run fixtures    # 重生成 tests/cli/fixtures 下的界面快照
bun run shots       # 重生成 docs/shots 下的 README 截图
bun run build       # 编译当前平台的单文件二进制到 dist/
bun run web         # 打包浏览器版到 dist-web/
bun run web:serve   # 本地预览浏览器版 http://127.0.0.1:3030
```

界面快照、截图和字符肖像都是生成物，不能手改；玩家可见的改动需要在同一提交里
升级 `package.json` 的版本并重新生成产物。网页版发布前要把 `dist-web/` 的产物
同步到 `docs/web/` 并删除旧的 chunk 文件。完整的贡献流程和发布规则见
[参与贡献](docs/CONTRIBUTING.md)。

## About the AI in this repository

本仓库的代码绝大多数由大型语言模型在人类指导与审阅下写成：上游项目如此，
这个 fork 的中文化、浏览器版以及后续修复同样由 AI 智能体协作完成。这不是事后
补上的免责声明，而是它被建造出来的方式，也解释了为什么这里如此依赖机械验证：
快照夹具、语料审计和架构边界测试存在的意义，是让生成的代码接受可复核的检验，
而不是依靠感觉去信任它。

- **先读再信。** 正确性的依据是测试、审计与数据，不是署名。代码与语料冲突时，
  以语料为准。
- **贡献不看是谁敲的键盘。** 无论代码来自人还是 AI，都按同一套规则评审；请在
  PR 描述里披露 AI 参与。
- **原则上不接受 AI 生成代码的人，请不要贡献，也请考虑不要使用。** 这是自洽的
  立场，没人会试图说服你；fork、重写或离开都可以。

## 声明

Slay the CLI 中文版是一个非官方、非商业的同人重实现，与 Mega Crit Games LLC
没有任何关联，也未获其认可、赞助或授权。仓库不包含任何游戏代码，事件与规则
说明为改写文案；卡牌、遗物、状态等名称采用官方简体中文译名，事件表保留的英文
原句仅作为查找键，不会作为界面文案显示。唯一收录的游戏美术是标识程序用的官方
应用图标 `assets/icon.ico`（旋转 180 度以区分原版），其版权归 Mega Crit Games
LLC 所有，其余字符肖像是由生成器输出的派生作品。
这里不能替代拥有原版游戏：**请购买 [Slay the Spire](https://store.steampowered.com/app/646570/Slay_the_Spire/)。**
完整声明见 [docs/LEGAL.md](docs/LEGAL.md)。

上游项目：[slay-the-cli](https://github.com/anthonykrivonos/slay-the-cli)。
感谢上游作者，以及所有公开分享游戏数据与文档的社区项目。
