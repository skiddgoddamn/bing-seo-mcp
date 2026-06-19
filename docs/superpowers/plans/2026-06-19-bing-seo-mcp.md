# bing-seo-mcp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A TypeScript MCP (stdio) server exposing the full Bing Webmaster Tools API for SEO management, modeled on `f:\projects\metrika-mcp`.

**Architecture:** A `Server` from `@modelcontextprotocol/sdk` over stdio. `index.ts` registers tool definitions + handlers and routes calls through a `dispatch()` that enforces READONLY/CONFIRM guards and auth. `api.ts` is a thin Bing Webmaster JSON client (`apikey` query param) with retry/backoff. One tool file `tools/webmaster.ts` holds all SEO tools. Auth is a single API key persisted to `~/.bing-seo-mcp/config.json`.

**Tech Stack:** Node ≥ 20, TypeScript (NodeNext), `@modelcontextprotocol/sdk` ^1.12.0, `tsx` + `node:test` for tests.

## Global Constraints

- Package name `bing-seo-mcp`; bin `bing-seo-mcp`; `"type": "module"`; `engines.node >= 20`.
- Author `skiddgoddamn <zaytsv.business@mail.ru>`; license MIT.
- Tool name prefixes: `bing_` for API tools, `b_` for auth tools.
- Env var prefix `B_` (`B_READONLY`, `B_CONFIRM`, `B_LOG_LEVEL`, `B_LOG_FILE`, `B_LOG_BODIES`); config dir override `BING_MCP_CONFIG_DIR`; key fallback `BING_API_KEY`.
- All API calls: `https://ssl.bing.com/webmaster/api.svc/json/{Method}?apikey=<KEY>`. GET for reads, POST (JSON body) for writes.
- Mutating-name tokens: `_add`, `_submit`, `_remove`, `_block`, `_verify`.
- Every git commit uses author email `zaytsv.business@list.ru`; NO `Co-Authored-By` trailer.
- tsconfig identical to template: target ES2022, module/moduleResolution NodeNext, outDir `build`, rootDir `src`, strict, esModuleInterop, skipLibCheck.

---

### Task 1: Project scaffold (package.json, tsconfig, types, log, config)

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`
- Create: `src/types.ts`, `src/log.ts`, `src/config.ts`

**Interfaces:**
- Produces: `ToolDef`, `Handler`, `ToolContext`, `text(data)` from `types.ts`; `log` + `LOG_BODIES` from `log.ts`; `loadConfig()`, `saveConfig(cfg)`, `StoredConfig` from `config.ts`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "bing-seo-mcp",
  "version": "1.0.0",
  "description": "MCP server for Bing Webmaster Tools — SEO site management, URL submission, sitemaps, stats, keywords",
  "license": "MIT",
  "author": "skiddgoddamn <zaytsv.business@mail.ru>",
  "type": "module",
  "bin": { "bing-seo-mcp": "build/index.js" },
  "files": ["build"],
  "engines": { "node": ">=20" },
  "keywords": ["mcp", "model-context-protocol", "bing", "bing-webmaster", "seo", "claude"],
  "scripts": {
    "build": "tsc",
    "start": "node build/index.js",
    "test": "node --import tsx --test test/*.test.ts",
    "prepublishOnly": "npm run build"
  },
  "dependencies": { "@modelcontextprotocol/sdk": "^1.12.0" },
  "devDependencies": { "@types/node": "^22.0.0", "tsx": "^4.19.0", "typescript": "^5.6.0" }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "build",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": false,
    "sourceMap": false
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 3: Create `.gitignore` and `.env.example`**

`.gitignore`:
```
node_modules
build
*.log
```

`.env.example`:
```
# Bing Webmaster API key (Bing Webmaster Tools → Settings → API access → API Key)
BING_API_KEY=
# Optional guards
B_READONLY=false
B_CONFIRM=false
# Logging
B_LOG_LEVEL=INFO
B_LOG_BODIES=false
# Config dir override (default ~/.bing-seo-mcp)
# BING_MCP_CONFIG_DIR=
```

- [ ] **Step 4: Create `src/types.ts`**

```ts
import type { Tool, CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export type ToolDef = Tool;
export interface ToolContext { apiKey: string; }
export type Handler = (args: Record<string, unknown>, ctx: ToolContext) => Promise<CallToolResult>;

export function text(data: unknown): CallToolResult {
  const body = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: "text", text: body }] };
}
```

- [ ] **Step 5: Create `src/log.ts`**

```ts
import { appendFileSync } from "node:fs";

type Level = "DEBUG" | "INFO" | "WARNING" | "ERROR";
const ORDER: Record<Level, number> = { DEBUG: 10, INFO: 20, WARNING: 30, ERROR: 40 };
const level = (process.env.B_LOG_LEVEL || "INFO").toUpperCase() as Level;
const threshold = ORDER[level] ?? 20;
export const LOG_BODIES = (process.env.B_LOG_BODIES || "").toLowerCase() === "true";
const logFile = process.env.B_LOG_FILE || "";

function emit(l: Level, msg: string): void {
  if (ORDER[l] < threshold) return;
  const line = `${l} ${msg}\n`;
  process.stderr.write(line);
  if (logFile) { try { appendFileSync(logFile, line); } catch { /* ignore */ } }
}

export const log = {
  debug: (m: string) => emit("DEBUG", m),
  info: (m: string) => emit("INFO", m),
  warning: (m: string) => emit("WARNING", m),
  error: (m: string) => emit("ERROR", m),
};
```

- [ ] **Step 6: Create `src/config.ts`**

```ts
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

export interface StoredConfig { api_key?: string; }

function configDir(): string {
  return process.env.BING_MCP_CONFIG_DIR || join(homedir(), ".bing-seo-mcp");
}
function configPath(): string { return join(configDir(), "config.json"); }

export function loadConfig(): StoredConfig {
  try {
    const parsed = JSON.parse(readFileSync(configPath(), "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as StoredConfig) : {};
  } catch { return {}; }
}

export function saveConfig(cfg: StoredConfig): void {
  mkdirSync(configDir(), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(cfg, null, 2), "utf8");
}
```

- [ ] **Step 7: Initialize npm + commit**

Run: `npm install`
Expected: `node_modules` created, no errors.

```bash
git add -A
git commit -m "chore: scaffold bing-seo-mcp (package, tsconfig, types, log, config)"
```

---

### Task 2: API client (`src/api.ts`)

**Files:**
- Create: `src/api.ts`
- Test: `test/api.test.ts`

**Interfaces:**
- Consumes: `log`, `LOG_BODIES` from `log.ts`; `AuthError` from `auth.ts` (defined in Task 3 — for now import lazily; see note).
- Produces:
  - `class AuthError extends Error` — **defined in auth.ts (Task 3)**; `api.ts` imports it.
  - `requestWithRetry(url, init, opts?): Promise<Response>` — retry on 429/500/502/503/504.
  - `bingCall(method, ctx, init?: { httpMethod?: "GET"|"POST"; params?, body? }): Promise<any>` — builds URL `https://ssl.bing.com/webmaster/api.svc/json/{method}?apikey=...`, throws `AuthError` on 401/403, throws `Error` on Bing `ErrorCode`.
  - `annotateBatch(data): any` — adds `_partial_success` when a batch field contains per-item errors.

> **Ordering note:** Task 3 (auth.ts) defines `AuthError` and `currentApiKey()`. To avoid a forward-reference, implement `auth.ts` Step "AuthError + currentApiKey" BEFORE `api.ts` if working strictly in order. The plan keeps them as separate tasks; `api.ts` imports `{ AuthError, currentApiKey } from "./auth.js"`.

- [ ] **Step 1: Write the failing test `test/api.test.ts`**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { requestWithRetry, bingCall } from "../src/api.ts";

test("requestWithRetry retries on 503 then succeeds", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls < 2) return new Response("busy", { status: 503 });
    return new Response(JSON.stringify({ d: [] }), { status: 200 });
  };
  const resp = await requestWithRetry("http://x", {}, { fetchImpl: fakeFetch as any, sleep: async () => {}, maxAttempts: 3 });
  assert.equal(resp.status, 200);
  assert.equal(calls, 2);
});

test("bingCall returns parsed body on 200", async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ d: { Sites: [] } }), { status: 200 });
  const data = await bingCall("GetUserSites", { apiKey: "k" }, { fetchImpl: fakeFetch as any });
  assert.deepEqual(data, { d: { Sites: [] } });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `../src/api.ts` / exports undefined.

- [ ] **Step 3: Implement `src/api.ts`**

```ts
import { AuthError, currentApiKey } from "./auth.js";
import { log, LOG_BODIES } from "./log.js";
import type { ToolContext } from "./types.js";

const BASE = "https://ssl.bing.com/webmaster/api.svc/json";
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

interface RetryOpts { fetchImpl?: typeof fetch; maxAttempts?: number; sleep?: (ms: number) => Promise<void>; }

export async function requestWithRetry(url: string, init: RequestInit, opts: RetryOpts = {}): Promise<Response> {
  const f = opts.fetchImpl ?? fetch;
  const maxAttempts = opts.maxAttempts ?? 4;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let delay = 1000;
  let resp = await f(url, init);
  for (let attempt = 1; attempt < maxAttempts; attempt++) {
    if (!RETRY_STATUS.has(resp.status)) break;
    const ra = resp.headers.get("Retry-After");
    const wait = ra && /^\d+$/.test(ra) ? Number(ra) * 1000 : delay;
    log.warning(`HTTP ${resp.status} from ${url} — retry ${attempt}/${maxAttempts - 1} in ${wait}ms`);
    await sleep(wait);
    delay = Math.min(delay * 2, 30000);
    resp = await f(url, init);
  }
  return resp;
}

export function annotateBatch(data: any): any {
  const d = data?.d;
  if (!d || typeof d !== "object") return data;
  const issues: any[] = [];
  for (const [key, val] of Object.entries(d)) {
    if (!Array.isArray(val)) continue;
    val.forEach((item: any, idx: number) => {
      if (item && typeof item === "object" && (item.ErrorCode || item.Error)) {
        issues.push({ list: key, index: idx, error: item.ErrorCode ?? item.Error, message: item.Message });
      }
    });
  }
  if (!issues.length) return data;
  return { ...data, _partial_success: { ok: false, error_count: issues.length, issues } };
}

interface CallInit { httpMethod?: "GET" | "POST"; params?: Record<string, unknown>; body?: unknown; fetchImpl?: typeof fetch; }

export async function bingCall(method: string, ctx: ToolContext, init: CallInit = {}): Promise<any> {
  const key = ctx.apiKey || currentApiKey();
  const qs = new URLSearchParams({ apikey: key });
  if (init.params) for (const [k, v] of Object.entries(init.params)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)));
    else qs.append(k, String(v));
  }
  const url = `${BASE}/${method}?${qs.toString()}`;
  const httpMethod = init.httpMethod ?? (init.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = {};
  const reqInit: RequestInit = { method: httpMethod, headers };
  if (init.body !== undefined) { headers["Content-Type"] = "application/json"; reqInit.body = JSON.stringify(init.body); }
  if (LOG_BODIES) log.debug(`REQUEST ${httpMethod} ${method}: ${reqInit.body ?? ""}`.slice(0, 2000));
  const resp = await requestWithRetry(url, reqInit, { fetchImpl: init.fetchImpl });
  if (resp.status === 401 || resp.status === 403) throw new AuthError();
  const textBody = await resp.text();
  if (resp.status >= 400) throw new Error(`Bing API error ${resp.status}: ${textBody.slice(0, 500)}`);
  let data: any;
  try { data = textBody ? JSON.parse(textBody) : { success: true }; }
  catch { return { raw: textBody }; }
  if (data && data.ErrorCode) throw new Error(`Bing API error ${data.ErrorCode}: ${data.Message ?? ""}`);
  if (LOG_BODIES) log.debug(`RESPONSE ${resp.status}: ${JSON.stringify(data).slice(0, 2000)}`);
  return annotateBatch(data);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS (both api tests).
> Note: `auth.ts` must exist for the import to resolve. If running tasks strictly in order, create the minimal `auth.ts` from Task 3 Step 3 first, then return here. Subagent-driven execution handles this via the ordering note above.

- [ ] **Step 5: Commit**

```bash
git add src/api.ts test/api.test.ts
git commit -m "feat: Bing Webmaster JSON client with retry"
```

---

### Task 3: Auth (`src/auth.ts`) — API key

**Files:**
- Create: `src/auth.ts`
- Test: `test/auth.test.ts`

**Interfaces:**
- Consumes: `loadConfig/saveConfig/StoredConfig` (config.ts), `text/ToolDef/Handler` (types.ts), `bingCall` (api.ts — used by validator).
- Produces:
  - `class AuthError extends Error`
  - `initAuth()`, `currentApiKey(): string`, `setApiKey(k)`
  - `authRequiredPayload(reason): Record<string, unknown>`
  - `setValidator(fn)` / default validator calling `GetUserSites`
  - `AUTH_TOOLS: ToolDef[]` = `b_auth_status`, `b_set_apikey`
  - `authHandlers: Record<string, Handler>`

- [ ] **Step 1: Write the failing test `test/auth.test.ts`**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { initAuth, currentApiKey, setValidator, authHandlers } from "../src/auth.ts";

test("b_set_apikey saves a valid key", async () => {
  process.env.BING_MCP_CONFIG_DIR = "./.tmp-bing-test";
  initAuth();
  setValidator(async () => true);
  const res = await authHandlers["b_set_apikey"]({ api_key: "abc123" }, { apiKey: "" });
  const body = JSON.parse((res.content[0] as any).text);
  assert.equal(body.ok, true);
  assert.equal(currentApiKey(), "abc123");
});

test("b_set_apikey rejects an invalid key", async () => {
  process.env.BING_MCP_CONFIG_DIR = "./.tmp-bing-test";
  setValidator(async () => false);
  const res = await authHandlers["b_set_apikey"]({ api_key: "bad" }, { apiKey: "" });
  const body = JSON.parse((res.content[0] as any).text);
  assert.equal(body.ok, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — module `../src/auth.ts` not found.

- [ ] **Step 3: Implement `src/auth.ts`**

```ts
import { loadConfig, saveConfig, type StoredConfig } from "./config.js";
import { text } from "./types.js";
import type { ToolDef, Handler } from "./types.js";

export class AuthError extends Error {
  constructor(message = "Bing Webmaster API key is missing or invalid") { super(message); this.name = "AuthError"; }
}

export const API_KEY_HELP_URL = "https://www.bing.com/webmasters/ (Settings → API access → API Key)";

let state: StoredConfig = {};

export function initAuth(): void {
  const file = loadConfig();
  state = { api_key: file.api_key ?? process.env.BING_API_KEY ?? "" };
}

export function currentApiKey(): string { return state.api_key ?? ""; }
export function setApiKey(k: string): void { state.api_key = k; saveConfig({ api_key: k || undefined }); }

export function authRequiredPayload(reason: string): Record<string, unknown> {
  return {
    authorization_required: true,
    reason,
    get_api_key_url: API_KEY_HELP_URL,
    next_step: "Get your API key from Bing Webmaster Tools, then call b_set_apikey with it.",
  };
}

// Validator: lazily import bingCall to avoid a circular import at module load.
async function defaultValidator(key: string): Promise<boolean> {
  const { bingCall } = await import("./api.js");
  try { await bingCall("GetUserSites", { apiKey: key }); return true; }
  catch (e) { if (e instanceof AuthError) return false; throw e; }
}
let validator: (key: string) => Promise<boolean> = defaultValidator;
export function setValidator(fn: (key: string) => Promise<boolean>): void { validator = fn; }

export const AUTH_TOOLS: ToolDef[] = [
  { name: "b_auth_status", description: "Show Bing auth status: whether an API key is configured and valid.", inputSchema: { type: "object", properties: {} } },
  {
    name: "b_set_apikey",
    description: "Save the Bing Webmaster Tools API key. Validated via GetUserSites before saving. Get it at Bing Webmaster Tools → Settings → API access → API Key.",
    inputSchema: { type: "object", properties: { api_key: { type: "string", description: "Bing Webmaster API key" } }, required: ["api_key"] },
  },
];

export const authHandlers: Record<string, Handler> = {
  async b_auth_status() {
    const key = currentApiKey();
    let valid: boolean | "unknown" = "unknown";
    if (key) { try { valid = await validator(key); } catch { valid = "unknown"; } }
    return text({ api_key_set: Boolean(key), api_key_valid: valid, get_api_key_url: API_KEY_HELP_URL,
      hint: key ? "Configured. If calls fail, the key may be wrong — re-run b_set_apikey." : "Call b_set_apikey with your Bing Webmaster API key." });
  },
  async b_set_apikey(args) {
    const key = String(args.api_key ?? "").trim();
    if (!key) return text({ ok: false, error: "api_key is required" });
    let ok: boolean;
    try { ok = await validator(key); } catch (e) { return text({ ok: false, error: `Could not validate key: ${e instanceof Error ? e.message : String(e)}` }); }
    if (!ok) return text({ ok: false, error: "API key invalid or rejected by Bing — not saved." });
    setApiKey(key);
    return text({ ok: true, message: "Bing API key validated and saved." });
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS (auth + api tests).

- [ ] **Step 5: Commit**

```bash
git add src/auth.ts test/auth.test.ts
git commit -m "feat: Bing API-key auth with validation"
```

---

### Task 4: Webmaster tools (`src/tools/webmaster.ts`)

**Files:**
- Create: `src/tools/webmaster.ts`
- Test: `test/webmaster.test.ts`

**Interfaces:**
- Consumes: `bingCall` (api.ts), `text/ToolDef/Handler` (types.ts).
- Produces: `webmasterTools: ToolDef[]`, `webmasterHandlers: Record<string, Handler>`.

Bing methods reference (siteUrl is required by most; passed as query param for GET, in body for POST):
- Reads (GET, `params`): `GetUserSites`, `GetSiteRoles?siteUrl=`, `GetUrlSubmissionQuota?siteUrl=`, `GetFeeds?siteUrl=`, `GetRankAndTrafficStats?siteUrl=`, `GetQueryStats?siteUrl=`, `GetPageStats?siteUrl=`, `GetPageQueryStats?siteUrl=&page=`, `GetCrawlStats?siteUrl=`, `GetCrawlIssues?siteUrl=`, `GetKeyword?q=&country=&language=&startDate=&endDate=`, `GetRelatedKeywords?q=&country=&language=&startDate=&endDate=`, `GetBlockedUrls?siteUrl=`.
- Writes (POST, JSON `body`): `AddSite` `{siteUrl}`, `VerifySite` `{siteUrl}`, `SubmitUrl` `{siteUrl,url}`, `SubmitUrlBatch` `{siteUrl,urlList:[...]}`, `SubmitContent` `{siteUrl,url,httpMessage,structuredData?,dynamicServing?}`, `SubmitFeed` `{siteUrl,feedUrl}`, `AddBlockedUrl` `{siteUrl,blockedUrl,entityType,date?}`, `RemoveBlockedUrl` `{siteUrl,blockedUrl,entityType}`, `AddDeepLinkBlock` `{siteUrl,market,searchUrl,deepLinkUrl}`.

- [ ] **Step 1: Write the failing test `test/webmaster.test.ts`**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { webmasterTools, webmasterHandlers } from "../src/tools/webmaster.ts";

test("webmasterTools exposes core tools", () => {
  const names = webmasterTools.map((t) => t.name);
  for (const n of ["bing_sites_get", "bing_submit_url", "bing_submit_url_batch", "bing_sitemap_submit", "bing_query_stats", "bing_block_url_add"]) {
    assert.ok(names.includes(n), `missing ${n}`);
  }
});

test("bing_submit_url posts siteUrl + url", async () => {
  let captured: any = null;
  // monkeypatch via injected fetch through ctx is not available; assert handler returns text shape with a mocked global fetch
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    captured = { url, body: init?.body ? JSON.parse(init.body) : null };
    return new Response(JSON.stringify({ d: true }), { status: 200 });
  }) as any;
  try {
    const res = await webmasterHandlers["bing_submit_url"]({ site_url: "https://a.com", url: "https://a.com/p" }, { apiKey: "k" });
    const body = JSON.parse((res.content[0] as any).text);
    assert.deepEqual(body, { d: true });
    assert.equal(captured.body.siteUrl, "https://a.com");
    assert.equal(captured.body.url, "https://a.com/p");
    assert.ok(String(captured.url).includes("SubmitUrl?apikey=k"));
  } finally { globalThis.fetch = realFetch; }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — module `../src/tools/webmaster.ts` not found.

- [ ] **Step 3: Implement `src/tools/webmaster.ts`**

```ts
import { bingCall } from "../api.js";
import { text } from "../types.js";
import type { ToolDef, Handler } from "../types.js";

const siteUrl = { type: "string", description: "Verified site URL, e.g. https://example.com" } as const;

export const webmasterTools: ToolDef[] = [
  { name: "bing_sites_get", description: "Bing: list all sites for the authenticated user.", inputSchema: { type: "object", properties: {} } },
  { name: "bing_site_add", description: "Bing: add a site to the account.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_site_verify", description: "Bing: trigger verification for a site (after placing the verification token).", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_site_roles", description: "Bing: get roles/owners of a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_submit_url", description: "Bing: submit a single URL for indexing.", inputSchema: { type: "object", properties: { site_url: siteUrl, url: { type: "string", description: "URL to submit" } }, required: ["site_url", "url"] } },
  { name: "bing_submit_url_batch", description: "Bing: submit multiple URLs for indexing in one batch.", inputSchema: { type: "object", properties: { site_url: siteUrl, urls: { type: "array", items: { type: "string" }, description: "URLs to submit" } }, required: ["site_url", "urls"] } },
  { name: "bing_submit_content", description: "Bing: submit a URL together with its HTTP content (content submission API).", inputSchema: { type: "object", properties: { site_url: siteUrl, url: { type: "string" }, http_message: { type: "string", description: "Base64 of the full HTTP response (headers+body) per Bing spec" }, structured_data: { type: "string" }, dynamic_serving: { type: "integer", description: "0 none,1 desktop,2 mobile,3 AMP" } }, required: ["site_url", "url", "http_message"] } },
  { name: "bing_url_quota", description: "Bing: get daily/monthly URL submission quota for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_sitemaps_get", description: "Bing: list submitted sitemaps/feeds for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_sitemap_submit", description: "Bing: submit a sitemap/feed URL for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl, feed_url: { type: "string", description: "Sitemap URL" } }, required: ["site_url", "feed_url"] } },

  { name: "bing_rank_traffic_stats", description: "Bing: get rank and traffic stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_query_stats", description: "Bing: get search query stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_page_stats", description: "Bing: get per-page traffic stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_page_query_stats", description: "Bing: get query stats for a specific page.", inputSchema: { type: "object", properties: { site_url: siteUrl, page: { type: "string", description: "Page URL" } }, required: ["site_url", "page"] } },
  { name: "bing_crawl_stats", description: "Bing: get crawl stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_crawl_issues", description: "Bing: get crawl issues (errors) for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_keyword_get", description: "Bing: get impression/keyword data for an exact query.", inputSchema: { type: "object", properties: { q: { type: "string", description: "Keyword/query" }, country: { type: "string", description: "Country code, e.g. us, ru" }, language: { type: "string", description: "Language code, e.g. en-US, ru-RU" }, start_date: { type: "string", description: "YYYY-MM-DD" }, end_date: { type: "string", description: "YYYY-MM-DD" } }, required: ["q", "country", "language", "start_date", "end_date"] } },
  { name: "bing_related_keywords", description: "Bing: get related keywords for a query.", inputSchema: { type: "object", properties: { q: { type: "string" }, country: { type: "string" }, language: { type: "string" }, start_date: { type: "string" }, end_date: { type: "string" } }, required: ["q", "country", "language", "start_date", "end_date"] } },

  { name: "bing_blocked_urls_get", description: "Bing: list blocked URLs for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_block_url_add", description: "Bing: block a URL or directory from Bing search.", inputSchema: { type: "object", properties: { site_url: siteUrl, blocked_url: { type: "string" }, entity_type: { type: "integer", description: "0 Page, 1 Directory" }, date: { type: "string", description: "Optional expiry date" } }, required: ["site_url", "blocked_url", "entity_type"] } },
  { name: "bing_block_url_remove", description: "Bing: remove a URL block.", inputSchema: { type: "object", properties: { site_url: siteUrl, blocked_url: { type: "string" }, entity_type: { type: "integer", description: "0 Page, 1 Directory" } }, required: ["site_url", "blocked_url", "entity_type"] } },
  { name: "bing_deep_link_block", description: "Bing: add a deep link block.", inputSchema: { type: "object", properties: { site_url: siteUrl, market: { type: "string" }, search_url: { type: "string" }, deep_link_url: { type: "string" } }, required: ["site_url", "market", "search_url", "deep_link_url"] } },
];

const get = (method: string, params: Record<string, unknown>): Handler => async (args, ctx) =>
  text(await bingCall(method, ctx, { httpMethod: "GET", params: mapParams(params, args) }));
const post = (method: string, mapBody: (a: Record<string, unknown>) => Record<string, unknown>): Handler => async (args, ctx) =>
  text(await bingCall(method, ctx, { httpMethod: "POST", body: mapBody(args) }));

function mapParams(spec: Record<string, unknown>, args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [apiKey, argKey] of Object.entries(spec)) {
    const v = args[String(argKey)];
    if (v !== undefined && v !== null) out[apiKey] = v;
  }
  return out;
}

export const webmasterHandlers: Record<string, Handler> = {
  bing_sites_get: get("GetUserSites", {}),
  bing_site_add: post("AddSite", (a) => ({ siteUrl: a.site_url })),
  bing_site_verify: post("VerifySite", (a) => ({ siteUrl: a.site_url })),
  bing_site_roles: get("GetSiteRoles", { siteUrl: "site_url" }),

  bing_submit_url: post("SubmitUrl", (a) => ({ siteUrl: a.site_url, url: a.url })),
  bing_submit_url_batch: post("SubmitUrlBatch", (a) => ({ siteUrl: a.site_url, urlList: a.urls })),
  bing_submit_content: post("SubmitContent", (a) => ({ siteUrl: a.site_url, url: a.url, httpMessage: a.http_message, structuredData: a.structured_data, dynamicServing: a.dynamic_serving })),
  bing_url_quota: get("GetUrlSubmissionQuota", { siteUrl: "site_url" }),

  bing_sitemaps_get: get("GetFeeds", { siteUrl: "site_url" }),
  bing_sitemap_submit: post("SubmitFeed", (a) => ({ siteUrl: a.site_url, feedUrl: a.feed_url })),

  bing_rank_traffic_stats: get("GetRankAndTrafficStats", { siteUrl: "site_url" }),
  bing_query_stats: get("GetQueryStats", { siteUrl: "site_url" }),
  bing_page_stats: get("GetPageStats", { siteUrl: "site_url" }),
  bing_page_query_stats: get("GetPageQueryStats", { siteUrl: "site_url", page: "page" }),
  bing_crawl_stats: get("GetCrawlStats", { siteUrl: "site_url" }),
  bing_crawl_issues: get("GetCrawlIssues", { siteUrl: "site_url" }),

  bing_keyword_get: get("GetKeyword", { q: "q", country: "country", language: "language", startDate: "start_date", endDate: "end_date" }),
  bing_related_keywords: get("GetRelatedKeywords", { q: "q", country: "country", language: "language", startDate: "start_date", endDate: "end_date" }),

  bing_blocked_urls_get: get("GetBlockedUrls", { siteUrl: "site_url" }),
  bing_block_url_add: post("AddBlockedUrl", (a) => ({ siteUrl: a.site_url, blockedUrl: a.blocked_url, entityType: a.entity_type, date: a.date })),
  bing_block_url_remove: post("RemoveBlockedUrl", (a) => ({ siteUrl: a.site_url, blockedUrl: a.blocked_url, entityType: a.entity_type })),
  bing_deep_link_block: post("AddDeepLinkBlock", (a) => ({ siteUrl: a.site_url, market: a.market, searchUrl: a.search_url, deepLinkUrl: a.deep_link_url })),
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS (webmaster + auth + api tests).

- [ ] **Step 5: Commit**

```bash
git add src/tools/webmaster.ts test/webmaster.test.ts
git commit -m "feat: Bing Webmaster tools (sites, submit, sitemaps, stats, keywords, blocks)"
```

---

### Task 5: Server entry + dispatch (`src/index.ts`)

**Files:**
- Create: `src/index.ts`
- Test: `test/dispatch.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `ALL_TOOLS`, `HANDLERS`, `registerTools`, `isMutating(name)`, `dispatch(name, args)`, `main()`.

- [ ] **Step 1: Write the failing test `test/dispatch.test.ts`**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isMutating, dispatch, ALL_TOOLS } from "../src/index.ts";

test("isMutating detects write tools", () => {
  assert.equal(isMutating("bing_submit_url"), true);
  assert.equal(isMutating("bing_block_url_add"), true);
  assert.equal(isMutating("bing_sites_get"), false);
  assert.equal(isMutating("b_set_apikey"), false); // auth tools never mutating
});

test("dispatch returns authorization_required when no key", async () => {
  process.env.BING_MCP_CONFIG_DIR = "./.tmp-bing-empty";
  process.env.BING_API_KEY = "";
  const res = await dispatch("bing_sites_get", {});
  const body = JSON.parse((res.content[0] as any).text);
  assert.equal(body.authorization_required, true);
});

test("ALL_TOOLS includes auth + webmaster tools", () => {
  const names = ALL_TOOLS.map((t) => t.name);
  assert.ok(names.includes("b_set_apikey"));
  assert.ok(names.includes("bing_sites_get"));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — module `../src/index.ts` not found.

- [ ] **Step 3: Implement `src/index.ts`**

```ts
#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ToolDef, Handler } from "./types.js";
import { text } from "./types.js";
import { initAuth, currentApiKey, AuthError, authRequiredPayload, AUTH_TOOLS, authHandlers } from "./auth.js";
import { webmasterTools, webmasterHandlers } from "./tools/webmaster.js";
import { log } from "./log.js";

const READONLY = (process.env.B_READONLY || "").toLowerCase() === "true";
const CONFIRM = (process.env.B_CONFIRM || "").toLowerCase() === "true";

initAuth();

const MUTATING_TOKENS = ["_add", "_submit", "_remove", "_block", "_verify"];
const AUTH_TOOL_NAMES = new Set(AUTH_TOOLS.map((t) => t.name));

export function isMutating(name: string): boolean {
  if (AUTH_TOOL_NAMES.has(name)) return false;
  return MUTATING_TOKENS.some((t) => name.includes(t));
}

export const ALL_TOOLS: ToolDef[] = [...AUTH_TOOLS];
export const HANDLERS: Record<string, Handler> = { ...authHandlers };
export function registerTools(defs: ToolDef[], handlers: Record<string, Handler>): void {
  ALL_TOOLS.push(...defs); Object.assign(HANDLERS, handlers);
}
registerTools(webmasterTools, webmasterHandlers);

function deny(reason: string): CallToolResult { log.warning(`DENIED: ${reason}`); return text({ denied: true, reason }); }

export async function dispatch(name: string, rawArgs: Record<string, unknown>): Promise<CallToolResult> {
  const args = { ...rawArgs };
  const confirm = Boolean(args.confirm); delete args.confirm;

  if (AUTH_TOOL_NAMES.has(name)) return authHandlers[name](args, { apiKey: "" });

  const mutating = isMutating(name);
  if (mutating && READONLY) return deny(`Tool '${name}' is blocked: server runs in READ-ONLY mode (B_READONLY=true).`);
  if (mutating && CONFIRM && !confirm)
    return text({ confirm_required: true, tool: name, arguments: args, note: "Mutating operation and B_CONFIRM is enabled. Re-call with confirm=true to execute." });

  if (!currentApiKey()) return text(authRequiredPayload("No Bing API key configured"));

  const handler = HANDLERS[name];
  if (!handler) return text({ error: `Unknown tool: ${name}` });
  try { return await handler(args, { apiKey: currentApiKey() }); }
  catch (e) {
    if (e instanceof AuthError) return text(authRequiredPayload("API key invalid — re-run b_set_apikey"));
    log.error(`Tool ${name} failed: ${e instanceof Error ? e.stack || e.message : String(e)}`);
    return { content: [{ type: "text", text: `Error: ${e instanceof Error ? e.message : String(e)}` }] };
  }
}

function augment(tool: ToolDef): ToolDef {
  const schema = JSON.parse(JSON.stringify(tool.inputSchema ?? { type: "object", properties: {} }));
  schema.properties ??= {};
  if (CONFIRM && isMutating(tool.name)) schema.properties.confirm ??= { type: "boolean", description: "Must be true to execute this mutating call (B_CONFIRM is enabled)." };
  return { ...tool, inputSchema: schema };
}

const server = new Server({ name: "bing-seo", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: ALL_TOOLS.map(augment) }));
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;
  return dispatch(name, args as Record<string, unknown>);
});

export async function main(): Promise<void> {
  initAuth();
  if (!currentApiKey()) log.warning("No Bing API key configured yet — use b_set_apikey. Server starting anyway.");
  log.info(`Starting bing-seo MCP server (tools=${ALL_TOOLS.length})`);
  await server.connect(new StdioServerTransport());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
```

- [ ] **Step 4: Run test to verify it passes, then build**

Run: `npm test`
Expected: PASS (all suites).
Run: `npm run build`
Expected: `tsc` succeeds, `build/index.js` created, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/index.ts test/dispatch.test.ts
git commit -m "feat: stdio server entry + dispatch with READONLY/CONFIRM guards"
```

---

### Task 6: README + docs

**Files:**
- Create: `README.md`
- Modify: (none)

- [ ] **Step 1: Write `README.md`**

Include: one-paragraph intro; prerequisites (Node ≥20); how to get the API key (Bing Webmaster Tools → Settings → API access → API Key); install/build (`npm install && npm run build`); Claude MCP config snippet:

```json
{
  "mcpServers": {
    "bing-seo": { "command": "node", "args": ["F:/projects/bing-seo-mcp/build/index.js"], "env": { "BING_API_KEY": "" } }
  }
}
```

Setup flow (`b_set_apikey` → `bing_sites_get`); env var table (`B_READONLY`, `B_CONFIRM`, `B_LOG_LEVEL`, `B_LOG_BODIES`, `BING_MCP_CONFIG_DIR`, `BING_API_KEY`); full tool list grouped as in the spec; note that `B_READONLY=true` blocks all `_add/_submit/_remove/_block/_verify` tools.

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: README with setup, config, and tool reference"
```

---

## Self-Review

- **Spec coverage:** auth (Task 3) ✓; sites/verify, submission, sitemaps, stats, keywords, blocks (Task 4) ✓; dispatch + READONLY/CONFIRM + retry (Tasks 2,5) ✓; errors → AuthError/authRequiredPayload (Tasks 2,3,5) ✓; partial-success for batch (Task 2 `annotateBatch`) ✓; tests (every task) ✓; README + env table (Task 6) ✓.
- **Placeholder scan:** none — all code is concrete.
- **Type consistency:** `ToolContext` uses `apiKey` everywhere; `bingCall(method, ctx, init)` signature consistent across api/auth/tools; `AuthError` defined once in auth.ts and imported by api.ts (lazy import inside validator avoids a load-time cycle).
