import { getCollection, type CollectionEntry } from 'astro:content';
import type { Lang } from './i18n';

export type Article = CollectionEntry<'articles'>;

/** Published articles in one language, newest first. */
export async function getArticles(lang: Lang) {
  const all = await getCollection('articles', ({ data }) => !data.draft && data.lang === lang);
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'gj', е: 'e', ж: 'zh', з: 'z', ѕ: 'dz', и: 'i',
  ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's',
  т: 't', ќ: 'kj', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', џ: 'dzh', ш: 'sh',
};

/** Clean, Latin-only web address for an article, based on its file name. */
export function slugOf(a: Article) {
  return slugFromId(a.id);
}

/** Translations live in _auto/<lang>/ but share the original's address (under /mk/ or /en/). */
export function slugFromId(id: string) {
  return id
    .replace(/^_auto\/[a-z]{2}\//, '')
    .toLowerCase()
    .replace(/[\u0400-\u04ff]/g, (ch) => CYR[ch] ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The original article and all its translations, keyed by language. */
export async function getVersions(a: Article) {
  const root = (x: Article) => slugFromId(x.data.translationOf ?? x.id);
  const mine = root(a);
  const all = await getCollection('articles', (x) => !x.data.draft && root(x) === mine);
  return Object.fromEntries(all.map((x) => [x.data.lang, x])) as Partial<Record<Lang, Article>>;
}
