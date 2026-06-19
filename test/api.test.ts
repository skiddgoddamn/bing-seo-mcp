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

test("bingCall throws AuthError when Bing returns HTTP 400 with ErrorCode 3 (InvalidApiKey)", async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ ErrorCode: 3, Message: "InvalidApiKey" }), { status: 400 });
  const { AuthError } = await import("../src/auth.ts");
  await assert.rejects(
    bingCall("GetUserSites", { apiKey: "bad-key" }, { fetchImpl: fakeFetch as any }),
    (e: unknown) => e instanceof AuthError,
  );
});

test("bingCall throws generic Error (not AuthError) for non-auth HTTP 400", async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ ErrorCode: 7, Message: "Bad" }), { status: 400 });
  const { AuthError } = await import("../src/auth.ts");
  await assert.rejects(
    bingCall("GetUserSites", { apiKey: "k" }, { fetchImpl: fakeFetch as any }),
    (e: unknown) => e instanceof Error && !(e instanceof AuthError),
  );
});
