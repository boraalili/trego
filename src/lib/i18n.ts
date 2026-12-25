import { CATEGORIES, type CategoryId } from '../config';

export const LANGS = ['sq', 'mk', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'sq';

export const LOCALES: Record<Lang, string> = { sq: 'sq-AL', mk: 'mk-MK', en: 'en-GB' };
export const LANG_NAMES: Record<Lang, string> = { sq: 'Shqip', mk: 'Македонски', en: 'English' };

const ui = {
  sq: {
    tagline: 'Lajme të besueshme, çdo ditë',
    home: 'Ballina',
    latest: 'Lajmet e fundit',
    mostRecent: 'Më të rejat',
    seeAll: 'Shiko të gjitha',
    readMore: 'Lexo më shumë',
    by: 'Nga',
    share: 'Shpërndaje',
    copyLink: 'Kopjo linkun',
    copied: 'U kopjua!',
    related: 'Lajme të ngjashme',
    about: 'Rreth nesh',
    contact: 'Kontakt',
    search: 'Kërko',
    searchPlaceholder: 'Kërko lajme…',
    menu: 'Menyja',
    close: 'Mbyll',
    categories: 'Kategoritë',
    followUs: 'Na ndiqni',
    rights: 'Të gjitha të drejtat të rezervuara.',
    noArticles: 'Ende nuk ka artikuj në këtë kategori.',
    sample: 'Përmbajtje shembull',
    language: 'Gjuha',
    notFound: 'Faqja nuk u gjet',
    autoTranslated: 'Ky lajm është përkthyer automatikisht nga {from}.',
    readOriginal: 'Lexo origjinalin',
    backHome: 'Kthehu në ballinë',
  },
  mk: {
    tagline: 'Веродостојни вести, секој ден',
    home: 'Почетна',
    latest: 'Најнови вести',
    mostRecent: 'Најново',
    seeAll: 'Види ги сите',
    readMore: 'Прочитај повеќе',
    by: 'Од',
    share: 'Сподели',
    copyLink: 'Копирај линк',
    copied: 'Копирано!',
    related: 'Слични вести',
    about: 'За нас',
    contact: 'Контакт',
    search: 'Пребарај',
    searchPlaceholder: 'Пребарај вести…',
    menu: 'Мени',
    close: 'Затвори',
    categories: 'Категории',
    followUs: 'Следете нè',
    rights: 'Сите права се задржани.',
    noArticles: 'Сè уште нема статии во оваа категорија.',
    sample: 'Пример содржина',
    language: 'Јазик',
    notFound: 'Страницата не е пронајдена',
    autoTranslated: 'Оваа вест е автоматски преведена од {from}.',
    readOriginal: 'Прочитај го оригиналот',
    backHome: 'Назад на почетна',
  },
  en: {
    tagline: 'Trusted news, every day',
    home: 'Home',
    latest: 'Latest news',
    mostRecent: 'Most recent',
    seeAll: 'See all',
    readMore: 'Read more',
    by: 'By',
    share: 'Share',
    copyLink: 'Copy link',
    copied: 'Copied!',
    related: 'Related articles',
    about: 'About',
    contact: 'Contact',
    search: 'Search',
    searchPlaceholder: 'Search news…',
    menu: 'Menu',
    close: 'Close',
    categories: 'Categories',
    followUs: 'Follow us',
    rights: 'All rights reserved.',
    noArticles: 'No articles in this category yet.',
    sample: 'Sample content',
    language: 'Language',
    notFound: 'Page not found',
    autoTranslated: 'This article was translated automatically from {from}.',
    readOriginal: 'Read the original',
    backHome: 'Back to the homepage',
  },
} as const;

/** Language names as written inside each language ("from Albanian" etc.). */
export const FROM_LANG: Record<Lang, Record<Lang, string>> = {
  sq: { sq: 'shqipja', mk: 'maqedonishtja', en: 'anglishtja' },
  mk: { sq: 'албански', mk: 'македонски', en: 'англиски' },
  en: { sq: 'Albanian', mk: 'Macedonian', en: 'English' },
};

export type UIKey = keyof (typeof ui)['sq'];
export const t = (lang: Lang, key: UIKey) => ui[lang][key];

/** Builds a site link that respects the base path and language prefix. */
export function url(lang: Lang, path = '') {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const prefix = lang === DEFAULT_LANG ? '' : `/${lang}`;
  const clean = path.replace(/^\/|\/$/g, '');
  return `${base}${prefix}/${clean ? clean + '/' : ''}`;
}

/** Plain asset link (e.g. favicon) with base path. */
export const asset = (p: string) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${p.replace(/^\//, '')}`;

export const catLabel = (id: CategoryId | string, lang: Lang) =>
  CATEGORIES.find((c) => c.id === id)?.[lang] ?? id;

export function formatDate(d: Date, lang: Lang, withTime = false) {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
    timeZone: 'Europe/Skopje',
  }).format(d);
}

/** getStaticPaths helper: sq lives at the root, mk/en under a prefix. */
export const langParams = () =>
  LANGS.map((l) => ({ params: { lang: l === DEFAULT_LANG ? undefined : l }, props: { lang: l } }));
