import assert from "node:assert/strict";
import { test } from "node:test";

test("a renewal cannot resurrect disabled credentials or replace a newer login", async () => {
  const originalFetch = globalThis.fetch;
  let exchangedResolve;
  const exchanged = new Promise(resolve => { exchangedResolve = resolve; });
  globalThis.fetch = () => exchanged;
  try {
    const store = await import("./vos-token-store.mjs");
    store.rememberTokens("disabled", { access: "expired", refresh: "old", expiresAt: 0 });
    const first = store.accessTokenFor("disabled");
    const concurrent = store.accessTokenFor("disabled");
    store.forgetTokens("disabled");
    exchangedResolve(Response.json({ access_token: "resurrected", refresh_token: "revoked", expires_in: 3600 }));
    assert.equal(await first, undefined);
    assert.equal(await concurrent, undefined);
    assert.equal(store.hasUsableTokens("disabled"), false);

    let secondExchangeResolve;
    const secondExchange = new Promise(resolve => { secondExchangeResolve = resolve; });
    globalThis.fetch = () => secondExchange;
    store.rememberTokens("reauthorized", { access: "old", refresh: "old", expiresAt: 0 });
    const second = store.accessTokenFor("reauthorized");
    store.rememberTokens("reauthorized", { access: "new-login", refresh: "new-grant", expiresAt: Date.now() + 3_600_000 });
    secondExchangeResolve(Response.json({ access_token: "stale-result", refresh_token: "old-grant", expires_in: 3600 }));
    assert.equal(await second, undefined);
    assert.equal(await store.accessTokenFor("reauthorized"), "new-login");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
