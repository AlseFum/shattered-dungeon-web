# Shattered Dungeon Web

Shattered Pixel Dungeon 的非官方、部分 Web 移植，使用 Vue 3 + TypeScript + Canvas 2D。规则核心与浏览器界面分离：`src/game` 保存权威状态并执行命令，`src/ui`/`src/renderer` 只消费投影。

欢迎 PR、fork 和二次修改；请保留许可证、来源说明和上游署名。

上游基线固定为提交 `57a4e06a4caf162446d1c28caa7983f0493fecf0`。本仓库不保存上游源码快照或项目文档；行为对照以[固定提交的上游源码](https://github.com/00-Evan/shattered-pixel-dungeon/tree/57a4e06a4caf162446d1c28caa7983f0493fecf0)为准。

公网试玩：https://152.136.119.107:5006/

当前版本可完成六职业开局、普通层推进、战斗、物品、商店与部分 Boss 流程，但仍是实验性移植，仍有内容和 UI 缺口；不要把“可运行”当成完整复刻。

## 本地运行

要求 Node.js 22.12+ 与 npm。

```bash
npm ci
npm run dev
```

生产构建与预览：

```bash
npm run build
npx vite preview
```

仓库不包含测试套件；`npm run typecheck` 只做 TypeScript 检查，`npm run build` 执行类型检查并生成 `dist/`。

## 贡献

欢迎 issue、PR 和 fork。提交前至少运行：

```bash
npm run typecheck
npm run build
```

仓库没有自动化测试；涉及规则核心的改动，请在 PR 中说明对照的上游行为或手动验证步骤。分发修改版时，请按 GPLv3 要求保留许可证与来源说明，并标明修改。

## 目录

```text
src/game/          权威规则核心：契约、引擎、生成、内容、RNG、调度、商店等
src/game/rooms/    房间构建器、特殊房与几何
src/renderer/game/ Canvas 2D 投影、精灵、瓦片与特效
src/ui/game/       Vue 场景/窗口、GameSession、文案、图标与样式
src/GameApp.vue    游戏外壳：HUD、背包、设置、交易与各类面板
src/adapters/      浏览器音频、存储、档案与排行榜适配
public/assets/     上游资源副本（精灵、界面、字体、音效等）
```

仓库只保留这份 README 作为项目说明；许可证与上游归属见 [LICENSE](LICENSE) 与下方来源说明。代码注释用于记录局部约束和上游出处，不替代上游源码。

## 许可证与来源

本项目以 **GNU General Public License v3.0 or later**（`GPL-3.0-or-later`）发布，完整许可证见 [LICENSE](LICENSE)，上游版权与归属见下方来源说明。

这是一个非官方、部分 Web 移植，与 Shattered Pixel Dungeon 作者 Evan Debenham、Pixel Dungeon 作者 Oleg Dolya 无隶属关系，也未获官方背书。

上游基线固定为提交 `57a4e06a4caf162446d1c28caa7983f0493fecf0`。行为对照以[固定提交的上游源码](https://github.com/00-Evan/shattered-pixel-dungeon/tree/57a4e06a4caf162446d1c28caa7983f0493fecf0)为准；本仓库不保存上游源码快照或项目文档。

- Shattered Pixel Dungeon：Copyright (C) 2014–2026 Evan Debenham，GPL-3.0-or-later。
- Pixel Dungeon：Copyright (C) 2012–2015 Oleg Dolya，GPL-3.0-or-later。
- `public/assets/` 中的美术、音频、字体、界面与文案资源复制/派生自上游，按 GPL-3.0-or-later 分发；部分音乐、字体可能另有作者与许可，详见上游 credits 与 `public/assets/interfaces/derived/README.md`。

本仓库即对应源码。分发构建产物时，请同时提供本仓库源码、构建说明与 `LICENSE`。上游许可证原文见[固定提交的 LICENSE.txt](https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/LICENSE.txt)。

## 边界

- 规则核心不依赖 Vue、DOM、Canvas 或浏览器计时器。
- UI 不直接修改 `WorldState`，也不消费玩法 RNG。
- 展示随机与规则随机分离；存档必须版本化并可往返恢复。
- 上游平台启动器、支付与原生商店属于平台边界，但设置、音频、输入与生命周期行为必须有 Web 实现。
