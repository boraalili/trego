import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getArticles, slugOf } from '../../lib/articles';
import { langParams, t, url, catLabel, type Lang } from '../../lib/i18n';
import { SITE } from '../../config';

export const getStaticPaths = () => langParams();

export async function GET(context: APIContext) {
  const lang = context.props.lang as Lang;
  const items = (await getArticles(lang)).slice(0, 50);
  return rss({
    title: `${SITE.name} – ${t(lang, 'tagline')}`,
    description: t(lang, 'tagline'),
    site: new URL(url(lang), context.site).href,
    items: items.map((a) => ({
      title: a.data.title,
      description: a.data.summary,
      pubDate: a.data.date,
      link: url(lang, `lajm/${slugOf(a)}`),
      categories: [catLabel(a.data.category, lang)],
      author: a.data.author,
    })),
    customData: `<language>${lang}</language>`,
  });
}
