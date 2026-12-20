# treGO

A fast, simple news portal for **Bashkim Alili**, built with [Astro](https://astro.build), hosted free on **GitHub Pages**, and edited through **[Pages CMS](https://pagescms.org)** so no code is needed to publish.

- **Languages:** Albanian (default, at `/`), Macedonian (`/mk/`), English (`/en/`). The whole interface is translated. Each article is written in one language and appears in that language's edition.
- **Sections:** Lokale, Politikë, Ekonomi, Sport, Kulturë, Botë.
- **Search:** [Pagefind](https://pagefind.app), runs in the browser, no server.
- **SEO:** meta tags, Open Graph/Twitter images (1200×630, generated from each article's photo), `sitemap-index.xml`, RSS per language (`/rss.xml`, `/mk/rss.xml`, `/en/rss.xml`).
- **Speed:** plain HTML + CSS, ~3 KB of JS, responsive WebP images. Lighthouse: 100 / 100 / 100 / 100 on mobile.

Editing guide for Bashkim (in Albanian): **[GUIDE.md](GUIDE.md)**.

---

## 1. First-time setup (step by step)

### 1.1 Create the GitHub repository
1. Sign in at https://github.com as **boraalili**.
2. Click **+** (top right) → **New repository**.
3. **Repository name:** `trego`.
4. Choose **Public**. (GitHub Pages is free only for public repos.)
5. Leave *Add a README*, *.gitignore* and *license* **unticked** so the repo is empty.
6. Click **Create repository**.

### 1.2 Put the code in it
Either let Claude push it, or do it yourself from this folder:
```bash
git remote add origin https://github.com/boraalili/trego.git
git push -u origin main
```

### 1.3 Turn on GitHub Pages
1. In the repo, open **Settings → Pages** (left sidebar).
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open the **Actions** tab. The *Deploy to GitHub Pages* workflow runs on every push. If it hasn't run yet, open it and click **Run workflow**.
4. After ~2 minutes the site is live at **https://boraalili.github.io/trego/**.

### 1.4 Connect Pages CMS
1. Go to https://app.pagescms.org and **Sign in with GitHub** (as boraalili).
2. When asked, **install the Pages CMS GitHub App**. Choose *Only select repositories* → `trego`.
3. Open the **trego** project, branch **main**. You'll see *Lajmet* (articles) and *Faqet* (About/Contact) in the sidebar.

### 1.5 Invite your dad (no GitHub account needed)
1. In the trego project in Pages CMS, open **Collaborators**.
2. Click **Invite collaborator**, enter his email address, send.
3. He opens the email, follows the link and signs in with that same email.
4. Give him [GUIDE.md](GUIDE.md) (print it, or send the link `https://github.com/boraalili/trego/blob/main/GUIDE.md`).

### 1.6 Remove the sample articles
The 14 sample articles are marked with a yellow "Përmbajtje shembull" badge (`sample: true`). Delete them in Pages CMS (or delete `src/content/articles/*` files with `sample: true` and the `shembull-*.jpg` images in `src/assets/images/`) once real articles exist. Keep at least one article per language so no edition is empty.

---

## 2. How publishing works

```
Bashkim clicks Save in Pages CMS
        → Pages CMS commits a Markdown file to main
        → GitHub Actions builds the site (≈1–2 min)
        → GitHub Pages serves the new version
```
Nothing else runs: no server, no database, no monthly cost.

---

## 3. Add a custom domain later (e.g. `trego.mk`)

1. Buy the domain from any registrar.
2. In `astro.config.mjs` change:
   ```js
   site: 'https://trego.mk',
   base: '/',
   ```
   and commit. (The `base: '/trego'` is only needed while the site lives in a sub-folder of github.io.)
3. In the repo go to **Settings → Pages → Custom domain**, enter `trego.mk`, save.
4. At your registrar's DNS settings add:
   - For the bare domain `trego.mk`, four **A** records pointing to
     `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
     (and optionally **AAAA** records `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`).
   - For `www.trego.mk`, a **CNAME** record pointing to `boraalili.github.io`.
5. Wait for DNS (minutes to a few hours), then tick **Enforce HTTPS** in Settings → Pages.

Check GitHub's current instructions too: https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site

---

## 4. Customising

| What | Where |
| --- | --- |
| **Accent colour** (dark blue) and other colours | `src/styles/global.css`, the `--accent`, `--accent-strong` and `--accent-soft` variables at the top. Also update `theme-color` in `src/layouts/Base.astro`. |
| **Fonts** | `--serif` / `--sans` in `global.css`, and the two `@fontsource-variable/...` imports in `src/layouts/Base.astro`. |
| **Logo** | `src/components/Logo.astro`. To use an image: put `logo.svg` in `public/` and replace the `<span class="logo">…</span>` with `<img src={import.meta.env.BASE_URL + 'logo.svg'} alt="treGO" height="40" />`. |
| **Favicon / share image** | `public/favicon.svg`, `public/apple-touch-icon.png` (180×180), `public/og-default.png` (1200×630, used for pages without their own photo). |
| **Social links** (footer) | `src/config.ts` → `SITE.social`. Empty links are hidden. |
| **Categories** | `src/config.ts` → `CATEGORIES` (labels in all three languages), **and** the `category` list in `.pages.yml`. Don't change an `id` once articles use it. |
| **Interface text** (buttons, menus) | `src/lib/i18n.ts`. |
| **About / Contact text** | Pages CMS → *Faqet*, or `src/content/pages/*.md`. |
| **Editor form** (field names, help text) | `.pages.yml`. |

---

## 5. Working locally (optional)

Requires Node.js 22.23 or newer.
```bash
npm install
npm run dev       # http://localhost:4321/trego/  (search only works after a build)
npm run build     # builds to dist/ and creates the search index
npm run preview
```

## 6. Project layout
```
.pages.yml                 Pages CMS editor config
.github/workflows/         GitHub Actions deploy
src/config.ts              site name, owner, socials, categories
src/content/articles/      articles (Markdown, one file each)
src/content/pages/         About & Contact in 3 languages
src/assets/images/         uploaded photos (optimised at build)
src/lib/                   translations, helpers
src/components/, views/, layouts/, pages/   the templates
src/styles/global.css      colours, fonts, base styles
```

## 7. Troubleshooting
- **An article doesn't appear:** check it isn't marked *Draft*, and check the **Actions** tab. A red ✗ usually means a required field (title, summary, category, photo) is missing; the log says which file.
- **Search finds nothing locally:** run `npm run build && npm run preview`; the index is created at build time.
