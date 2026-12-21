// ─────────────────────────────────────────────────────────────
// treGO site settings. Edit this file to change the name,
// social links and owner. Colours live in src/styles/global.css.
// ─────────────────────────────────────────────────────────────

// Where the site's files live on GitHub (used by the /admin editor).
export const GITHUB = { owner: 'boraalili', repo: 'trego', branch: 'main' };

export const SITE = {
  name: 'treGO',
  owner: 'Bashkim Alili',
  // Leave a link empty ('') to hide its icon in the footer.
  social: {
    facebook: '',
    instagram: '',
    x: '',
    youtube: '',
  },
};

// The six sections of the site. The `id` is used in web addresses
// and in each article's "category" field, so don't change ids once
// articles exist. Labels can be changed freely.
export const CATEGORIES = [
  { id: 'lokale', sq: 'Lokale', mk: 'Локални', en: 'Local' },
  { id: 'politike', sq: 'Politikë', mk: 'Политика', en: 'Politics' },
  { id: 'ekonomi', sq: 'Ekonomi', mk: 'Економија', en: 'Economy' },
  { id: 'sport', sq: 'Sport', mk: 'Спорт', en: 'Sport' },
  { id: 'kulture', sq: 'Kulturë', mk: 'Култура', en: 'Culture' },
  { id: 'bote', sq: 'Botë', mk: 'Свет', en: 'World' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
