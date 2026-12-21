import { marked } from 'marked';
import TurndownService from 'turndown';
import * as yaml from 'js-yaml';
import { GitHub, GitHubError, KEY_PATH, bytesToB64, lock, unlock, type Repo, type Vault } from './github';

// ── config & state ────────────────────────────────────────────
const app = document.getElementById('app')!;
const cfg = JSON.parse(app.dataset.cfg!) as {
  repo: Repo;
  base: string;
  categories: { id: string; label: string }[];
  defaultAuthor: string;
};
const ARTICLES = 'src/content/articles';
const PAGES = 'src/content/pages';
const IMAGES = 'src/assets/images';
const IMG_PREFIX = '../../assets/images/';
const RAW = `https://raw.githubusercontent.com/${cfg.repo.owner}/${cfg.repo.repo}/${cfg.repo.branch}/`;
const TOKEN_KEY = 'trego-editor-token';

const pub = new GitHub(cfg.repo);
let gh: GitHub | null = null;
let token = '';
let vault: Vault | null = null;

interface Entry { path: string; name: string; data: Record<string, any>; body: string; loaded: boolean }
let tab: 'articles' | 'pages' = 'articles';
let files: { name: string; path: string }[] = [];
let entries: Entry[] = [];
let shown = 0;
const PAGE_SIZE = 25;

let editing: Entry | null = null;
let photo: { path: string; base64?: string; url: string } | null = null;
const pendingImages = new Map<string, string>(); // path → base64, for images added in the body

// ── tiny helpers ──────────────────────────────────────────────
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const views = ['loading', 'login', 'setup', 'password', 'list', 'edit'] as const;
function show(v: (typeof views)[number]) {
  for (const id of views) $(`#v-${id}`).hidden = id !== v;
  $('#bar-actions').hidden = !(v === 'list' || v === 'edit' || v === 'password');
  window.scrollTo(0, 0);
}
function err(id: string, msg = '') {
  const el = $(`#${id}`);
  el.textContent = msg;
  el.hidden = !msg;
}
let toastTimer = 0;
function toast(html: string, kind: '' | 'ok' | 'bad' = '', ms = 6000) {
  const t = $('#toast');
  t.className = `toast ${kind}`;
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => (t.hidden = true), ms);
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const catLabel = (id: string) => cfg.categories.find((c) => c.id === id)?.label ?? id;
const LANG_LABEL: Record<string, string> = { sq: 'Shqip', mk: 'Maqedonisht', en: 'Anglisht' };
const imgUrl = (p?: string) => (p && p.startsWith(IMG_PREFIX) ? RAW + IMAGES + '/' + p.slice(IMG_PREFIX.length) : p || '');

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'gj', е: 'e', ж: 'zh', з: 'z', ѕ: 'dz', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj',
  м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ќ: 'kj', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', џ: 'dzh', ш: 'sh',
};
const slugify = (s: string) =>
  s.toLowerCase().replace(/[\u0400-\u04ff]/g, (ch) => CYR[ch] ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '') || 'lajm';

const pad = (n: number) => String(n).padStart(2, '0');
/** Local date-time with offset, e.g. 2026-12-21T22:30:00+01:00 */
function isoLocal(d: Date) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}
const toInputDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtDate = (v: any) => {
  const d = new Date(v);
  return isNaN(+d) ? '' : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// ── front matter ──────────────────────────────────────────────
function parseMd(text: string): { data: Record<string, any>; body: string } {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  const data = (yaml.load(m[1], { schema: yaml.JSON_SCHEMA }) as Record<string, any>) ?? {};
  return { data, body: m[2].replace(/^\n+/, '') };
}
function stringifyMd(data: Record<string, any>, body: string) {
  const lines = Object.entries(data)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? JSON.stringify(v) : String(v)}`);
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}

// ── body editor: HTML ⇄ Markdown ──────────────────────────────
const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', emDelimiter: '*', codeBlockStyle: 'fenced' });
td.addRule('repoImages', {
  filter: 'img',
  replacement: (_c, node) => {
    const el = node as HTMLImageElement;
    const src = el.dataset.path || el.getAttribute('src') || '';
    return src ? `\n\n![${(el.alt || '').replace(/]/g, '')}](${src})\n\n` : '';
  },
});
td.addRule('dropEmpty', { filter: (n) => n.nodeName === 'DIV' && !n.textContent?.trim() && !n.querySelector('img'), replacement: () => '\n' });

function mdToEditorHtml(md: string) {
  const html = marked.parse(md, { async: false }) as string;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  tpl.content.querySelectorAll('script,style,iframe').forEach((n) => n.remove());
  tpl.content.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (src.startsWith(IMG_PREFIX)) { img.dataset.path = src; img.src = imgUrl(src); }
  });
  return tpl.innerHTML;
}

// ── images: shrink before upload ──────────────────────────────
async function prepareImage(file: File, maxW = 1920) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.85));
  const base64 = bytesToB64(new Uint8Array(await blob.arrayBuffer()));
  const name = `${slugify(file.name.replace(/\.[^.]+$/, ''))}-${Date.now().toString(36)}.jpg`;
  return { name, base64, url: URL.createObjectURL(blob) };
}

// ── auth ──────────────────────────────────────────────────────
function friendly(e: unknown) {
  if (e instanceof GitHubError) {
    if (e.status === 401) return 'Çelësi i GitHub-it nuk vlen më (ka skaduar ose është fshirë). Pronari i faqes duhet të vendosë një çelës të ri.';
    if (e.status === 403 || e.status === 404) return 'Nuk ka leje për të ruajtur. Kontrolloni lejet e çelësit të GitHub-it.';
    if (e.status === 409 || e.status === 422) return 'Dikush tjetër ruajti diçka në të njëjtën kohë. Provoni përsëri.';
    return `Gabim nga GitHub (${e.status}): ${e.message}`;
  }
  if (e instanceof TypeError) return 'Nuk ka lidhje me internetin. Kontrolloni lidhjen dhe provoni përsëri.';
  return String(e);
}

async function useToken(t: string, remember: boolean) {
  token = t;
  gh = new GitHub(cfg.repo, t);
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
}
function logout() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  token = '';
  gh = null;
  show('login');
}

async function start() {
  show('loading');
  try {
    vault = await pub.getVault();
  } catch (e) {
    $('#v-loading').innerHTML = `<p class="error">${esc(friendly(e))}</p>`;
    return;
  }
  if (!vault || new URLSearchParams(location.search).has('setup')) return show('setup');
  const saved = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  if (saved) {
    gh = new GitHub(cfg.repo, saved);
    token = saved;
    return openList();
  }
  show('login');
}

$('#f-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  const btn = f.querySelector('button')!;
  err('login-error');
  btn.disabled = true;
  btn.textContent = 'Duke kontrolluar…';
  try {
    vault = (await pub.getVault()) ?? vault;
    const t = vault && (await unlock(vault, (f.password as HTMLInputElement).value));
    if (!t) return err('login-error', 'Fjalëkalimi është i gabuar. Provoni përsëri.');
    await useToken(t, (f.remember as HTMLInputElement).checked);
    f.reset();
    openList();
  } catch (e2) {
    err('login-error', friendly(e2));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Hyr';
  }
});

$('#f-setup').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  const t = (f.token as HTMLInputElement).value.trim();
  const p1 = (f.password as HTMLInputElement).value;
  const p2 = (f.password2 as HTMLInputElement).value;
  err('setup-error');
  if (p1.length < 10) return err('setup-error', 'Fjalëkalimi duhet të ketë të paktën 10 shkronja.');
  if (p1 !== p2) return err('setup-error', 'Fjalëkalimet nuk përputhen.');
  const btn = f.querySelector('button')!;
  btn.disabled = true;
  btn.textContent = 'Duke ruajtur…';
  try {
    const test = new GitHub(cfg.repo, t);
    if (!(await test.canWrite())) throw new Error('Ky çelës nuk ka leje shkrimi (Contents: Read and write) për repon.');
    const v = await lock(t, p1);
    await test.commit('Editor: set up editor password', [{ path: KEY_PATH, text: JSON.stringify(v, null, 2) + '\n' }]);
    vault = v;
    await useToken(t, true);
    f.reset();
    history.replaceState(null, '', location.pathname);
    toast('Gati! Redaksia është konfiguruar.', 'ok');
    openList();
  } catch (e2) {
    err('setup-error', friendly(e2));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ruaj';
  }
});

$('#btn-logout').addEventListener('click', logout);
$('#btn-password').addEventListener('click', () => show('password'));
$('#f-password').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  const p1 = (f.password as HTMLInputElement).value;
  const p2 = (f.password2 as HTMLInputElement).value;
  err('password-error');
  if (p1.length < 10) return err('password-error', 'Fjalëkalimi duhet të ketë të paktën 10 shkronja.');
  if (p1 !== p2) return err('password-error', 'Fjalëkalimet nuk përputhen.');
  try {
    const v = await lock(token, p1);
    await gh!.commit('Editor: change password', [{ path: KEY_PATH, text: JSON.stringify(v, null, 2) + '\n' }]);
    vault = v;
    f.reset();
    toast('Fjalëkalimi u ndryshua.', 'ok');
    openList(false);
  } catch (e2) {
    err('password-error', friendly(e2));
  }
});

document.querySelectorAll('[data-back]').forEach((b) =>
  b.addEventListener('click', () => {
    if (!$('#v-edit').hidden && editorDirty() && !confirm('Ndryshimet nuk janë ruajtur. Të dilni pa i ruajtur?')) return;
    openList(false);
  }),
);

// ── list ──────────────────────────────────────────────────────
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) =>
  b.addEventListener('click', () => {
    tab = b.dataset.tab as typeof tab;
    document.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    openList();
  }),
);

async function openList(reload = true) {
  show('list');
  $('#btn-new').hidden = tab !== 'articles';
  $<HTMLInputElement>('#filter').hidden = tab !== 'articles';
  if (!reload && entries.length) return renderList();
  $('#items').innerHTML = '<li class="muted">Duke u ngarkuar…</li>';
  try {
    const dir = tab === 'articles' ? ARTICLES : PAGES;
    files = (await gh!.list(dir)).filter((f) => f.name.endsWith('.md')).sort((a, b) => b.name.localeCompare(a.name));
    entries = files.map((f) => ({ path: f.path, name: f.name, data: {}, body: '', loaded: false }));
    shown = 0;
    await loadMore();
  } catch (e) {
    if (e instanceof GitHubError && e.status === 401) {
      logout();
      return err('login-error', friendly(e));
    }
    $('#items').innerHTML = `<li class="error">${esc(friendly(e))}</li>`;
  }
}

async function loadEntry(en: Entry) {
  if (en.loaded) return en;
  const { text } = await gh!.readText(en.path);
  Object.assign(en, parseMd(text), { loaded: true });
  return en;
}

async function loadMore() {
  const next = entries.slice(shown, shown + PAGE_SIZE);
  await Promise.all(next.map(loadEntry));
  shown += next.length;
  renderList();
}
$('#btn-more').addEventListener('click', loadMore);
$('#filter').addEventListener('input', renderList);

function renderList() {
  const q = $<HTMLInputElement>('#filter').value.trim().toLowerCase();
  const list = entries.slice(0, shown).filter((en) => !q || String(en.data.title ?? '').toLowerCase().includes(q));
  const ul = $('#items');
  ul.innerHTML = '';
  if (!list.length) ul.innerHTML = '<li class="muted">Asnjë lajm.</li>';
  for (const en of list) {
    const d = en.data;
    const li = document.createElement('li');
    li.className = 'item';
    const meta =
      tab === 'articles'
        ? `${esc(catLabel(d.category))} · ${esc(LANG_LABEL[d.lang] ?? '')} · ${esc(fmtDate(d.date))}` +
          (d.draft ? '<span class="badge">Draft</span>' : '') +
          (d.featured ? '<span class="badge blue">Kryesor</span>' : '') +
          (d.sample ? '<span class="badge">Shembull</span>' : '')
        : esc(LANG_LABEL[d.lang] ?? '');
    li.innerHTML = `${tab === 'articles' ? (d.image ? `<img src="${esc(imgUrl(d.image))}" alt="" loading="lazy">` : '<span class="noimg"></span>') : ''}
      <div class="txt"><span class="t"></span><span class="m">${meta}</span></div>
      <div class="acts"><button type="button" class="btn ghost small" data-edit>Ndrysho</button>${tab === 'articles' ? '<button type="button" class="btn danger small" data-del>Fshi</button>' : ''}</div>`;
    li.querySelector('.t')!.textContent = d.title ?? en.name;
    li.querySelector('[data-edit]')!.addEventListener('click', () => openEditor(en));
    li.querySelector('[data-del]')?.addEventListener('click', () => removeEntry(en));
    ul.appendChild(li);
  }
  $('#btn-more').hidden = q !== '' || shown >= entries.length;
}

async function removeEntry(en: Entry) {
  if (!confirm(`Ta fshini lajmin "${en.data.title}"?\n\nLajmi do të zhduket nga faqja pas 2–3 minutash.`)) return;
  try {
    const sha = await gh!.commit(`Fshi: ${en.data.title}`, [], [en.path]);
    entries = entries.filter((x) => x !== en);
    shown = Math.max(0, shown - 1);
    renderList();
    watchDeploy(sha, 'Lajmi u fshi.');
  } catch (e) {
    toast(esc(friendly(e)), 'bad');
  }
}

// ── editor ────────────────────────────────────────────────────
const form = $<HTMLFormElement>('#f-edit');
const body = $('#body');
const catSel = $<HTMLSelectElement>('#category');
catSel.innerHTML = cfg.categories.map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('');
let snapshot = '';
const editorState = () => JSON.stringify([[...new FormData(form).entries()].map(([k, v]) => [k, String(v)]), body.innerHTML, photo?.path]);
// Form fields by name (avoids clashes with built-in properties like form.title / form.lang).
const fld = <T = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;
const editorDirty = () => snapshot !== '' && snapshot !== editorState();

$('#btn-new').addEventListener('click', () => openEditor(null));

async function openEditor(en: Entry | null) {
  if (en) {
    try { await loadEntry(en); } catch (e) { return toast(esc(friendly(e)), 'bad'); }
  }
  editing = en;
  pendingImages.clear();
  const isPage = tab === 'pages';
  document.querySelectorAll<HTMLElement>('[data-article]').forEach((el) => (el.hidden = isPage));
  const d = en?.data ?? {};
  $('#edit-title').textContent = isPage ? 'Ndrysho faqen' : en ? 'Ndrysho lajmin' : 'Lajm i ri';
  $('#btn-delete').hidden = !en || isPage;
  $('#btn-save').textContent = en ? 'Ruaj ndryshimet' : 'Publiko';
  fld('title').value = d.title ?? '';
  fld<HTMLTextAreaElement>('summary').value = d.summary ?? '';
  fld('imageCaption').value = d.imageCaption ?? '';
  catSel.value = d.category ?? cfg.categories[0].id;
  fld<HTMLSelectElement>('lang').value = d.lang ?? 'sq';
  fld('author').value = d.author ?? cfg.defaultAuthor;
  fld('date').value = toInputDate(d.date ? new Date(d.date) : new Date());
  fld('featured').checked = Boolean(d.featured);
  fld('draft').checked = Boolean(d.draft);
  photo = d.image ? { path: d.image, url: imgUrl(d.image) } : null;
  renderPhoto();
  body.innerHTML = en ? mdToEditorHtml(en.body) : '';
  err('edit-error');
  show('edit');
  snapshot = editorState();
  fld('title').focus();
}

function renderPhoto() {
  const img = $<HTMLImageElement>('#photo-preview');
  img.hidden = !photo;
  $('#photo-empty').hidden = Boolean(photo);
  if (photo) img.src = photo.url;
}

$<HTMLInputElement>('#photo-input').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const p = await prepareImage(file);
    photo = { path: IMG_PREFIX + p.name, base64: p.base64, url: p.url };
    renderPhoto();
  } catch {
    toast('Kjo foto nuk mund të hapet. Provoni një foto JPG ose PNG.', 'bad');
  }
  input.value = '';
});

// toolbar
document.querySelectorAll<HTMLButtonElement>('.toolbar [data-cmd]').forEach((b) =>
  b.addEventListener('click', () => { body.focus(); document.execCommand(b.dataset.cmd!); }),
);
document.querySelectorAll<HTMLButtonElement>('.toolbar [data-block]').forEach((b) =>
  b.addEventListener('click', () => { body.focus(); document.execCommand('formatBlock', false, b.dataset.block); }),
);
$('#btn-link').addEventListener('click', () => {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return toast('Zgjidhni (shënoni) fjalët që doni t\'i bëni link, pastaj shtypni Link.');
  const range = sel.getRangeAt(0);
  let urlv = prompt('Adresa e linkut (p.sh. https://…):', 'https://');
  if (!urlv || urlv === 'https://') return;
  if (!/^https?:\/\//i.test(urlv)) urlv = 'https://' + urlv;
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand('createLink', false, urlv);
});
let bodyRange: Range | null = null;
$('#btn-body-image').addEventListener('click', () => {
  const sel = window.getSelection();
  bodyRange = sel && sel.rangeCount && body.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  $<HTMLInputElement>('#body-image-input').click();
});
$<HTMLInputElement>('#body-image-input').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const p = await prepareImage(file, 1600);
    const path = IMG_PREFIX + p.name;
    pendingImages.set(path, p.base64);
    const img = document.createElement('img');
    img.src = p.url;
    img.dataset.path = path;
    img.alt = '';
    const para = document.createElement('p');
    para.appendChild(img);
    if (bodyRange) {
      bodyRange.collapse(false);
      const block = (bodyRange.startContainer as HTMLElement).closest?.('p,h2,h3,blockquote,li') ?? bodyRange.startContainer.parentElement?.closest('p,h2,h3,blockquote,li');
      if (block && body.contains(block)) block.after(para);
      else body.appendChild(para);
    } else body.appendChild(para);
  } catch {
    toast('Kjo foto nuk mund të hapet. Provoni një foto JPG ose PNG.', 'bad');
  }
});
// Paste as plain text so formatting from Word/websites doesn't come along.
body.addEventListener('paste', (e) => {
  e.preventDefault();
  const text = e.clipboardData?.getData('text/plain') ?? '';
  document.execCommand('insertText', false, text);
});

$('#btn-delete').addEventListener('click', async () => {
  if (!editing) return;
  const en = editing;
  snapshot = '';
  await removeEntry(en);
  openList(false);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err('edit-error');
  const isPage = tab === 'pages';
  const title = fld('title').value.trim();
  const summary = fld<HTMLTextAreaElement>('summary').value.trim();
  const problems: string[] = [];
  if (!title) problems.push('Titulli');
  if (!isPage && !summary) problems.push('Përmbledhja');
  if (!isPage && !photo) problems.push('Fotoja kryesore');
  if (problems.length) return err('edit-error', `Plotësoni: ${problems.join(', ')}.`);

  const markdown = td.turndown(body.innerHTML).replace(/\n{3,}/g, '\n\n');
  const old = editing?.data ?? {};
  let data: Record<string, any>;
  let path: string;
  if (isPage) {
    data = { ...old, title };
    path = editing!.path;
  } else {
    const when = fld('date').value ? new Date(fld('date').value) : new Date();
    data = {
      ...old,
      title,
      summary,
      category: catSel.value,
      lang: fld<HTMLSelectElement>('lang').value,
      image: photo!.path,
      imageCaption: fld('imageCaption').value.trim(),
      author: fld('author').value.trim() || cfg.defaultAuthor,
      date: isoLocal(when),
      featured: fld('featured').checked,
      draft: fld('draft').checked,
    };
    if (old.sample === undefined) delete data.sample;
    if (editing) path = editing.path;
    else {
      const stem = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}-${slugify(title)}`;
      path = `${ARTICLES}/${stem}.md`;
      for (let i = 2; files.some((f) => f.path === path) || (await gh!.exists(path)); i++) path = `${ARTICLES}/${stem}-${i}.md`;
    }
  }

  const out: { path: string; text?: string; base64?: string }[] = [{ path, text: stringifyMd(data, markdown) }];
  if (photo?.base64) out.push({ path: `${IMAGES}/${photo.path.slice(IMG_PREFIX.length)}`, base64: photo.base64 });
  for (const [p, b64] of pendingImages) if (markdown.includes(p)) out.push({ path: `${IMAGES}/${p.slice(IMG_PREFIX.length)}`, base64: b64 });

  const btn = $<HTMLButtonElement>('#btn-save');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Duke ruajtur…';
  try {
    const sha = await gh!.commit(`${editing ? 'Ndrysho' : 'Lajm i ri'}: ${title}`, out);
    const name = path.split('/').pop()!;
    const saved: Entry = { path, name, data, body: markdown, loaded: true };
    if (editing) Object.assign(editing, saved);
    else {
      entries.unshift(saved);
      files.unshift({ name, path });
      shown++;
    }
    snapshot = '';
    if (photo) photo.base64 = undefined;
    pendingImages.clear();
    const link = isPage ? cfg.base : articleUrl(saved);
    watchDeploy(sha, data.draft ? 'U ruajt si draft (nuk shfaqet në faqe).' : 'U ruajt!', data.draft ? undefined : link);
    openList(false);
  } catch (e2) {
    err('edit-error', friendly(e2));
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

const idSlug = (id: string) =>
  id.toLowerCase().replace(/[\u0400-\u04ff]/g, (ch) => CYR[ch] ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Same address the site builds for an article (see src/lib/articles.ts → slugOf). */
function articleUrl(en: Entry) {
  const prefix = en.data.lang && en.data.lang !== 'sq' ? `${en.data.lang}/` : '';
  return `${cfg.base.replace(/\/?$/, '/')}${prefix}lajm/${idSlug(en.name.replace(/\.md$/, ''))}/`;
}

// After saving, follow the site build so the editor knows when the change is live.
async function watchDeploy(sha: string, doneMsg: string, link?: string) {
  toast(`${esc(doneMsg)} Faqja po përditësohet… (2–3 minuta)`, '', 0);
  const started = Date.now();
  while (Date.now() - started < 8 * 60_000) {
    await new Promise((r) => setTimeout(r, 15_000));
    const s = await gh!.deployStatus(sha);
    if (s === 'done') {
      return toast(`✓ U publikua në faqe.${link ? ` <a href="${esc(link)}" target="_blank" rel="noopener">Shiko →</a>` : ''}`, 'ok', 20000);
    }
    if (s === 'failed') return toast('Ndryshimi u ruajt, por faqja nuk u përditësua. Kërkoni ndihmë nga pronari i faqes.', 'bad', 0);
    if (s === 'unknown') break;
  }
  toast(`${esc(doneMsg)} Ndryshimi do të shfaqet në faqe pas pak minutash.`, 'ok', 15000);
}

window.addEventListener('beforeunload', (e) => {
  if (!$('#v-edit').hidden && editorDirty()) e.preventDefault();
});

start();
