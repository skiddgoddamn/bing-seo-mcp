import { test } from "node:test";
import assert from "node:assert/strict";
import { isMutating, dispatch, ALL_TOOLS } from "../src/index.ts";
import { initAuth } from "../src/auth.ts";

test("isMutating detects write tools", () => {
  assert.equal(isMutating("bing_submit_url"), true);
  assert.equal(isMutating("bing_block_url_add"), true);
  assert.equal(isMutating("bing_sites_get"), false);
  assert.equal(isMutating("b_set_apikey"), false); // auth tools never mutating
});

test("dispatch returns authorization_required when no key", async () => {
  process.env.BING_MCP_CONFIG_DIR = "./.tmp-bing-empty";
  process.env.BING_API_KEY = "";
  initAuth();
  const res = await dispatch("bing_sites_get", {});
  const body = JSON.parse((res.content[0] as any).text);
  assert.equal(body.authorization_required, true);
});

test("ALL_TOOLS includes auth + webmaster tools", () => {
  const names = ALL_TOOLS.map((t) => t.name);
  assert.ok(names.includes("b_set_apikey"));
  assert.ok(names.includes("bing_sites_get"));
});
