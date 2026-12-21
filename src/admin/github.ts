// Small GitHub API client + password vault for the treGO editor.
// The GitHub key (a fine-grained token limited to this one repository) is stored
// in the repo as admin-key.json, encrypted with the editor's password
// (PBKDF2-SHA256, 600k rounds → AES-GCM). It is only ever decrypted in the browser.

export interface Repo { owner: string; repo: string; branch: string }

const API: string = import.meta.env.PUBLIC_TREGO_TEST_API || 'https://api.github.com'; // override only for local tests
export const KEY_PATH = 'admin-key.json';
const ITER = 600_000;

// ── base64 helpers ────────────────────────────────────────────
export const bytesToB64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
export const b64ToBytes = (s: string) => Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0));
export const textToB64 = (t: string) => bytesToB64(new TextEncoder().encode(t));
export const b64ToText = (s: string) => new TextDecoder().decode(b64ToBytes(s));

// ── password vault ────────────────────────────────────────────
export interface Vault { v: 1; iter: number; salt: string; iv: string; data: string }

async function deriveKey(password: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function lock(token: string, password: string): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITER);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token)));
  return { v: 1, iter: ITER, salt: bytesToB64(salt), iv: bytesToB64(iv), data: bytesToB64(data) };
}

/** Returns the token, or null if the password is wrong. */
export async function unlock(vault: Vault, password: string): Promise<string | null> {
  try {
    const key = await deriveKey(password, b64ToBytes(vault.salt), vault.iter);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(vault.iv) }, key, b64ToBytes(vault.data));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

// ── GitHub client ─────────────────────────────────────────────
export class GitHubError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export class GitHub {
  constructor(public r: Repo, private token?: string) {}

  private async req<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (init.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${API}${path}`, { ...init, headers, cache: 'no-store' });
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).message ?? msg; } catch {}
      throw new GitHubError(res.status, msg);
    }
    return res.status === 204 ? (undefined as T) : res.json();
  }

  private get base() { return `/repos/${this.r.owner}/${this.r.repo}`; }

  /** Public read of the vault (no token needed). Null if setup hasn't happened yet. */
  async getVault(): Promise<Vault | null> {
    try {
      const f = await this.req(`${this.base}/contents/${KEY_PATH}?ref=${this.r.branch}&t=${Date.now()}`);
      return JSON.parse(b64ToText(f.content));
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) return null;
      throw e;
    }
  }

  async canWrite() {
    const repo = await this.req(this.base);
    return Boolean(repo.permissions?.push);
  }

  async list(dir: string): Promise<{ name: string; path: string; sha: string }[]> {
    try {
      const items = await this.req(`${this.base}/contents/${dir}?ref=${this.r.branch}&t=${Date.now()}`);
      return items.filter((i: any) => i.type === 'file');
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) return [];
      throw e;
    }
  }

  async readText(path: string): Promise<{ text: string; sha: string }> {
    const f = await this.req(`${this.base}/contents/${path}?ref=${this.r.branch}&t=${Date.now()}`);
    return { text: b64ToText(f.content), sha: f.sha };
  }

  async exists(path: string) {
    try { await this.req(`${this.base}/contents/${path}?ref=${this.r.branch}`); return true; }
    catch (e) { if (e instanceof GitHubError && e.status === 404) return false; throw e; }
  }

  /** Writes several files (text or base64 binary) in ONE commit, so the site rebuilds once. */
  async commit(message: string, files: { path: string; text?: string; base64?: string }[], remove: string[] = []) {
    const ref = await this.req(`${this.base}/git/ref/heads/${this.r.branch}`);
    const parent = ref.object.sha;
    const parentCommit = await this.req(`${this.base}/git/commits/${parent}`);
    const tree: any[] = [];
    for (const f of files) {
      const blob = await this.req(`${this.base}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify(f.base64 != null ? { content: f.base64, encoding: 'base64' } : { content: f.text, encoding: 'utf-8' }),
      });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const path of remove) tree.push({ path, mode: '100644', type: 'blob', sha: null });
    const newTree = await this.req(`${this.base}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree }),
    });
    const commit = await this.req(`${this.base}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [parent] }),
    });
    await this.req(`${this.base}/git/refs/heads/${this.r.branch}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha }),
    });
    return commit.sha as string;
  }

  /** Status of the website build for a commit: 'pending' | 'done' | 'failed' | 'unknown'. */
  async deployStatus(sha: string): Promise<'pending' | 'done' | 'failed' | 'unknown'> {
    try {
      const runs = await this.req(`${this.base}/actions/runs?head_sha=${sha}&per_page=5`);
      const run = runs.workflow_runs?.[0];
      if (!run) return 'pending';
      if (run.status !== 'completed') return 'pending';
      return run.conclusion === 'success' ? 'done' : 'failed';
    } catch {
      return 'unknown';
    }
  }
}
