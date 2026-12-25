// Automatic translations for treGO.
//
// Runs in GitHub Actions before the site is built. For every published article
// it makes sure a translation exists in the other two site languages
// (sq / mk / en), stored in src/content/articles/_auto/<lang>/<same file name>.
// Only new or changed articles are sent to Claude; everything else is reused.
//
// Needs the ANTHROPIC_API_KEY secret. Without it, the script does nothing.
// Usage: node scripts/translate.mjs

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as yaml from 'js-yaml';
import Anthropic from '@anthropic-ai/sdk';

const ARTICLES = 'src/content/articles';
const AUTO = path.join(ARTICLES, '_auto');
const LANGS = ['sq', 'mk', 'en'];
const NAMES = { sq: 'Albanian', mk: 'Macedonian (Cyrillic script)', en: 'English' };
const MODEL = 'claude-opus-5-6';

// ── front matter helpers (same format the /admin editor writes) ──
function parseMd(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  return { data: yaml.load(m[1], { schema: yaml.JSON_SCHEMA }) ?? {}, body: m[2].replace(/^\n+/, '') };
}
function stringifyMd(data, body) {
  const lines = Object.entries(data)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? JSON.stringify(v) : String(v)}`);
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}
// Image paths are relative to the file, and translations sit two folders deeper.
const deepen = (s) => (s ?? '').replaceAll('../../assets/', '../../../../assets/');

const hashOf = (d, body) =>
  crypto.createHash('sha256').update(JSON.stringify([d.title, d.summary, d.imageCaption ?? '', body])).digest('hex').slice(0, 16);

// ── Claude ────────────────────────────────────────────────────
const schema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    imageCaption: { type: 'string' },
    body: { type: 'string' },
  },
  required: ['title', 'summary', 'imageCaption', 'body'],
  additionalProperties: false,
};

const SYSTEM = `You translate news articles for treGO, a local news portal from Kërçova (Kičevo), North Macedonia.
Translate faithfully and naturally, the way a professional newspaper in the target language would write it. Keep the meaning, tone and every fact; do not add, drop or comment on anything.
- Keep names of people, organisations and events recognisable; use the established spelling of place names in the target language (e.g. Kërçova → Кичево / Kičevo).
- The body is Markdown: keep its structure exactly (headings, lists, quotes, bold/italic, links). Never change image paths or URLs.
- Macedonian must be written in Cyrillic.
- If a field is empty, return it empty.`;

async function translate(client, src, from, to) {
  const input = {
    title: src.data.title ?? '',
    summary: src.data.summary ?? '',
    imageCaption: src.data.imageCaption ?? '',
    body: src.body,
  };
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Translate this article from ${NAMES[from]} to ${NAMES[to]}. Return the same four fields.\n\n${JSON.stringify(input, null, 2)}`,
      },
    ],
  });
  if (response.stop_reason !== 'end_turn') throw new Error(`stopped: ${response.stop_reason}`);
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

// ── main ──────────────────────────────────────────────────────
const sources = fs
  .readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.md'))
  .map((name) => ({ name, ...parseMd(fs.readFileSync(path.join(ARTICLES, name), 'utf8')) }))
  // Sample articles already come in all three languages, so they are skipped.
  .filter((a) => !a.data.draft && !a.data.sample && LANGS.includes(a.data.lang ?? 'sq'));

const wanted = new Set();
const todo = [];
let synced = 0;

for (const src of sources) {
  const from = src.data.lang ?? 'sq';
  const hash = hashOf(src.data, src.body);
  for (const to of LANGS.filter((l) => l !== from)) {
    const file = path.join(AUTO, to, src.name);
    wanted.add(file);
    const existing = fs.existsSync(file) ? parseMd(fs.readFileSync(file, 'utf8')) : null;
    if (existing?.data.sourceHash === hash) {
      // Text unchanged: just copy over category, photo, date etc. (no API call).
      const data = {
        ...existing.data,
        category: src.data.category,
        image: deepen(src.data.image),
        author: src.data.author,
        date: src.data.date,
        featured: src.data.featured,
        sample: src.data.sample,
      };
      const out = stringifyMd(data, existing.body);
      if (out !== fs.readFileSync(file, 'utf8')) { fs.writeFileSync(file, out); synced++; }
    } else {
      todo.push({ src, from, to, file, hash });
    }
  }
}

// Remove translations of articles that were deleted, made drafts, or changed language.
let removed = 0;
for (const lang of LANGS) {
  const dir = path.join(AUTO, lang);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (!wanted.has(file)) { fs.rmSync(file); removed++; }
  }
}

if (todo.length && !process.env.ANTHROPIC_API_KEY) {
  console.log(`translate: ${todo.length} translation(s) needed, but ANTHROPIC_API_KEY is not set. Skipping.`);
  todo.length = 0;
}

let done = 0;
let failed = 0;
if (todo.length) {
  const client = new Anthropic();
  // A few at a time keeps the run fast without hitting rate limits.
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let job; (job = queue.shift()); ) {
        const { src, from, to, file, hash } = job;
        try {
          const tr = await translate(client, src, from, to);
          const data = {
            title: tr.title,
            summary: tr.summary,
            category: src.data.category,
            lang: to,
            image: deepen(src.data.image),
            imageCaption: tr.imageCaption,
            author: src.data.author,
            date: src.data.date,
            featured: src.data.featured,
            draft: false,
            sample: src.data.sample,
            translationOf: src.name.replace(/\.md$/, ''),
            translatedFrom: from,
            sourceHash: hash,
          };
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, stringifyMd(data, deepen(tr.body)));
          done++;
          console.log(`translate: ${from}→${to} ${src.name}`);
        } catch (e) {
          failed++;
          console.warn(`translate: FAILED ${from}→${to} ${src.name}: ${e?.message ?? e}`);
        }
      }
    }),
  );
}

console.log(`translate: ${done} new, ${synced} updated, ${removed} removed, ${failed} failed.`);
