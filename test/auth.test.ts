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
