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
