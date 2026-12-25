# treGO

A fast, simple news portal for **Bashkim Alili**, built with [Astro](https://astro.build) and hosted free on **GitHub Pages**. It has its own editor at **`/admin/`**: Bashkim logs in with a password and writes, edits and deletes articles there. Readers just read; they never see the editor and need no account.

- **Languages:** Albanian (default, at `/`), Macedonian (`/mk/`), English (`/en/`). The whole interface is translated. Each article is written in one language and appears in that language's edition.
- **Sections:** Lokale, Politikë, Ekonomi, Sport, Kulturë, Botë.
- **Automatic translations:** every article is translated into the other two languages by Claude when the site builds (needs an Anthropic API key, see 1.6). Translated pages say so and link to the original.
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

### 1.4 Editor setup (once)
The editor saves articles straight into this repository through the GitHub API. It needs a GitHub key that can only touch this one repo. The key is stored in the repo as `admin-key.json`, **encrypted with your dad's password** (PBKDF2 600k rounds + AES-256-GCM), and is only ever decrypted in his browser.

1. Go to GitHub → your avatar → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
   (direct link: https://github.com/settings/personal-access-tokens/new).
2. **Token name:** `treGO editor`. **Expiration:** the longest offered (1 year). Put a reminder in your calendar.
3. **Repository access:** *Only select repositories* → `trego`.
4. **Permissions → Repository permissions:**
   - **Contents:** Read and write
   - **Actions:** Read-only (lets the editor show "✓ published")
   - (Metadata: Read-only is added automatically)
5. Click **Generate token** and copy it (starts with `github_pat_`).
6. Open **https://boraalili.github.io/trego/admin/**. Because no key exists yet you get the *Konfigurimi i parë* screen.
7. Paste the token, choose your dad's password (at least 10 characters; a short sentence is good, e.g. `Treg0-lajme-çdo-ditë`), click **Ruaj**.
8. Give him the password and [GUIDE.md](GUIDE.md).

**When the key expires** (once a year), or to replace it: create a new token as above, open **`/admin/?setup`**, paste it and set the password (it can be the same one).

**Security notes:** anyone can see the encrypted `admin-key.json`, so choose a password that isn't used anywhere else and isn't easy to guess. Even with the password, someone could only change this website's files, not your GitHub account. If the password ever leaks, delete the token on GitHub (that instantly locks everyone out) and run the setup again.

### 1.5 Remove the sample articles
The 14 sample articles are marked "Shembull" in the editor and with a yellow "Përmbajtje shembull" badge on the site (`sample: true`). Delete them in the editor once real articles exist. Keep at least one article per language so no edition is empty.

### 1.6 Automatic translations (Anthropic API key)
When your dad publishes in Albanian, the build also creates Macedonian and English versions (and the other way round for articles written in MK or EN). Translations are saved in `src/content/articles/_auto/<lang>/` and only redone when the article's text changes. Sample articles are skipped. Model: `claude-opus-5-6` (Anthropic requires 30-day data retention for it, which is the default for normal accounts).

1. Create an account at https://platform.claude.com, add a payment method and a few dollars of credit under **Billing**. A typical article costs roughly $0.05–0.15 for both translations.
2. Under **API keys**, create a key named `treGO translations` and copy it.
3. In GitHub: **trego → Settings → Secrets and variables → Actions → New repository secret**. Name: `ANTHROPIC_API_KEY`, value: the key. Save.
4. Open **Actions → Deploy to GitHub Pages → Run workflow** once to translate the articles that already exist.

Without the secret the site works exactly as before, just without translations. To set a monthly spending cap, use **Limits** in the Claude Console. To use a cheaper model, change `MODEL` in `scripts/translate.mjs` (e.g. `claude-haiku-5-5`).

---

## 2. How publishing works

```
Bashkim clicks Publiko in /admin/
        → the editor commits the article (and photos) to main in one commit
        → GitHub Actions translates it into the other two languages (if the key is set)
        → GitHub Actions builds the site (≈2–4 min)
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
| **Categories** | `src/config.ts` → `CATEGORIES` (labels in all three languages; the editor picks them up automatically). Don't change an `id` once articles use it. |
| **Interface text** (buttons, menus) | `src/lib/i18n.ts`. |
| **About / Contact text** | Editor → *Rreth nesh / Kontakt*, or `src/content/pages/*.md`. |
| **Editor** (fields, labels) | `src/pages/admin/index.astro` (layout) and `src/admin/app.ts` (logic). |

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
src/pages/admin/, src/admin/   the /admin editor
admin-key.json             encrypted editor key (created by setup)
.github/workflows/         GitHub Actions deploy
src/config.ts              site name, owner, socials, categories
src/content/articles/      articles (Markdown, one file each)
src/content/pages/         About & Contact in 3 languages
src/assets/images/         uploaded photos (optimised at build)
src/lib/                   UI translations, helpers
scripts/translate.mjs      automatic article translations (Claude)
src/content/articles/_auto/  generated translations (don't edit by hand)
src/components/, views/, layouts/, pages/   the templates
src/styles/global.css      colours, fonts, base styles
```

## 7. Troubleshooting
- **An article doesn't appear:** check it isn't marked *Draft*, and check the **Actions** tab.
- **Editor says the GitHub key is no longer valid:** it expired; see *When the key expires* above.
- **Forgot the password:** run `/admin/?setup` with a new token and choose a new password. A red ✗ usually means a required field (title, summary, category, photo) is missing; the log says which file.
- **Search finds nothing locally:** run `npm run build && npm run preview`; the index is created at build time.
