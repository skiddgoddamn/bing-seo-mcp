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
