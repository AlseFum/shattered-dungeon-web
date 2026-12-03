/*
 * Static content for the TitleScene menu destinations that do not have a
 * faithful scene port yet. Text is either the pinned upstream zh string
 * (messages/scenes/scenes_zh.properties, windows/windows_zh.properties) or an
 * explicit note that the destination is unimplemented. No fake data is shown.
 */
import { t } from './i18n'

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
  title: t('title.rankings'),
  body: [
    t('title.rankingsBody1'),
    t('title.rankingsBody2'),
  ],
  links: [{ label: t('title.rankingsLink'), href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/scenes/RankingsScene.java` }],
  note: t('title.rankingsNote'),
}

export const NEWS_NOTICE: TitleNotice = {
  title: t('title.news'),
  body: [
    t('title.newsBody1'),
    t('title.newsBody2'),
  ],
  links: [{ label: t('title.newsLink'), href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/services/news/News.java` }],
}

export const CHANGES_NOTICE: TitleNotice = {
  title: t('title.changes'),
  body: [
    t('title.changesBody1'),
    t('title.changesBody2'),
  ],
  links: [
    { label: t('title.changesLink'), href: `${UPSTREAM}/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/scenes/ChangesScene.java` },
  ],
  note: t('title.changesNote'),
}

export const ABOUT_NOTICE: TitleNotice = {
  title: t('title.about'),
  body: [
    t('title.aboutBody1'),
    t('title.aboutBody2'),
    t('title.aboutBody3'),
    t('title.aboutBody4'),
  ],
  links: [
    { label: t('title.aboutLinkSite'), href: 'https://ShatteredPixel.com' },
    { label: t('title.aboutLinkSource'), href: UPSTREAM },
    { label: t('title.aboutLinkLicense'), href: './LICENSE.txt' },
    { label: t('title.aboutLinkCredits'), href: './CREDITS.txt' },
  ],
  note: t('title.aboutNote'),
}

export const SUPPORT_NOTICE: TitleNotice = {
  title: t('title.support'),
  body: [
    t('title.supportBody1'),
    t('title.supportBody2'),
    t('title.supportBody3'),
  ],
  links: [{ label: t('title.supportLink'), href: 'https://www.patreon.com/ShatteredPixel' }],
  note: t('title.supportNote'),
}
