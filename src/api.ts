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
  const textBody = await resp.text();
  let data: any = undefined;
  try { data = textBody ? JSON.parse(textBody) : { success: true }; } catch { /* non-JSON */ }

  // Bing signals a bad/expired key as HTTP 400 + ErrorCode (2 NotAuthorized, 3 InvalidApiKey)
  const errCode = data && typeof data === "object" ? data.ErrorCode : undefined;
  const AUTH_ERROR_CODES = new Set([2, 3]);
  if (resp.status === 401 || resp.status === 403 || (errCode !== undefined && AUTH_ERROR_CODES.has(Number(errCode)))) {
    throw new AuthError(data?.Message ? `Bing: ${data.Message}` : undefined);
  }
  if (resp.status >= 400) throw new Error(`Bing API error ${resp.status}: ${textBody.slice(0, 500)}`);
  if (data === undefined) return { raw: textBody };
  if (data.ErrorCode) throw new Error(`Bing API error ${data.ErrorCode}: ${data.Message ?? ""}`);
  if (LOG_BODIES) log.debug(`RESPONSE ${resp.status}: ${JSON.stringify(data).slice(0, 2000)}`);
  return annotateBatch(data);
}
