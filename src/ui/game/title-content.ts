/*
 * Static content for the TitleScene menu destinations that do not have a
 * faithful scene port yet. Text is either the pinned upstream zh string
 * (messages/scenes/scenes_zh.properties, windows/windows_zh.properties) or an
 * explicit note that the destination is unimplemented. No fake data is shown.
 */

export const APP_VERSION = '0.1.0'

export interface TitleLink {
  readonly label: string
  readonly href: string
}

export interface TitleNotice {
  readonly title: string
  readonly body: readonly string[]
  readonly links: readonly TitleLink[]
  readonly note?: string
}

const UPSTREAM = 'https://github.com/00-Evan/shattered-pixel-dungeon/tree/57a4e06a4caf162446d1c28caa7983f0493fecf0'

export const RANKINGS_NOTICE: TitleNotice = {
  title: '排行榜',
  body: [
    '排行榜依赖上游 Statistics、GamesInProgress 与 RankingsScene；这些系统尚未移植。',
    '本移植没有伪造的得分、排名或游戏次数数据。',
  ],
  links: [{ label: '上游 RankingsScene.java', href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/scenes/RankingsScene.java` }],
  note: '未实现：统计、得分与排名保存。',
}

export const NEWS_NOTICE: TitleNotice = {
  title: '游戏新闻',
  body: [
    '上游游戏新闻来自 News 网络服务；Web 移植没有接入该服务，因此不显示任何新闻内容。',
    '未实现：新闻服务、未读计数与 NewsScene。',
  ],
  links: [{ label: '上游 News.java', href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/services/news/News.java` }],
}

export const CHANGES_NOTICE: TitleNotice = {
  title: '改动',
  body: [
    '上游 ChangesScene 展示各版本更新记录；本移植尚未复刻该界面。',
    '当前仓库的改动记录在 git 提交历史中，不冒充游戏内更新日志。',
  ],
  links: [
    { label: '上游 ChangesScene.java', href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/scenes/ChangesScene.java` },
  ],
  note: '未实现：游戏内更新记录界面。',
}

export const ABOUT_NOTICE: TitleNotice = {
  title: '关于',
  body: [
    'Shattered Pixel Dungeon 由 Evan Debenham 开发，基于 Watabou 的 Pixel Dungeon。',
    '启动图与地牢美术：Aleksandar Komitov；物品像素画：PumpkinVolt；附加像素画：Alastair Braun。',
    '音乐：Lumine Haaristo、Cube Code；音效：Celesti。',
    '本 Web 移植为非官方项目，固定上游 57a4e06，按 GPL-3.0-or-later 发布。许可证与上游署意见 LICENSE.txt 与 CREDITS.txt。',
  ],
  links: [
    { label: 'ShatteredPixel.com', href: 'https://ShatteredPixel.com' },
    { label: '上游源码（固定提交）', href: UPSTREAM },
    { label: '许可证（GPL-3.0-or-later）', href: './LICENSE.txt' },
    { label: '版权与署名', href: './CREDITS.txt' },
  ],
  note: 'AboutScene 的完整滚动署名页尚未复刻，本面板翻译了其主要署名与许可信息。',
}

export const SUPPORT_NOTICE: TitleNotice = {
  title: '支持游戏开发',
  body: [
    '《破碎像素地牢》是一款完全免费的游戏，有玩家的大方捐献支持开发者才能一直坚持开发。',
    '如果想支持原作，最好的方法是使用 Patreon 平台。Patreon 能提供稳定的收入源，也让开发者有方法回馈支持者。',
    '本 Web 移植不是官方版本，不接收赞助；以下链接指向原作者的官方支持页面。',
  ],
  links: [{ label: 'Patreon 赞助页面（原作）', href: 'https://www.patreon.com/ShatteredPixel' }],
  note: 'Patreon 奖励仅提供英文内容。',
}
