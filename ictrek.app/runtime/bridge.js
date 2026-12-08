(() => {
  const base = "/app/com.ictrek.openchamber/";
  if (window.parent !== window && new URLSearchParams(location.search).get("embedded") === "1") {
    try {
      const workspace = window.parent;
      if (workspace.__OPENCHAMBER_VOS_BASE__ === base && workspace.openchamberVosReady) {
        window.openchamberVosReady = workspace.openchamberVosReady;
        return;
      }
    } catch {
      // A cross-origin parent cannot share a workspace VOS session.
    }
  }
  const isString = value => Object(value) !== value && String(value) === value;
  var b64 = function (bytes) {
    return btoa(String.fromCharCode.apply(null, bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  };
  var rand = function (n) {
    return b64(crypto.getRandomValues(new Uint8Array(n || 32)));
  };

  // crypto.subtle only exists in a secure context, and an internal VOS portal is
  // often plain HTTP. PKCE still needs SHA-256 there, so carry a small one.
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };

  function sha256(data) {
    var len = data.length;
    var bits = len * 8;
    var padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
    padded.set(data);
    padded[len] = 0x80;
    var dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
    dv.setUint32(padded.length - 4, bits >>> 0);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Uint32Array(64);
    for (var i = 0; i < padded.length; i += 64) {
      for (var t = 0; t < 16; t += 1) w[t] = dv.getUint32(i + t * 4);
      for (t = 16; t < 64; t += 1) {
        var a15 = w[t - 15];
        var a2 = w[t - 2];
        var s0 = rotr(a15, 7) ^ rotr(a15, 18) ^ (a15 >>> 3);
        var s1 = rotr(a2, 17) ^ rotr(a2, 19) ^ (a2 >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t += 1) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var t1 = (h + S1 + ch + K256[t] + w[t]) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = new Uint8Array(32);
    var odv = new DataView(out.buffer);
    for (i = 0; i < 8; i += 1) odv.setUint32(i * 4, H[i]);
    return out;
  }

  function sha256Bytes(data) {
    if (crypto.subtle) {
      return crypto.subtle.digest('SHA-256', data).then(function (digest) {
        return new Uint8Array(digest);
      });
    }
    return Promise.resolve(sha256(data));
  }


  const clientId = "com.ictrek.openchamber";
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const bounded = promise => Promise.race([promise, sleep(10_000).then(() => {
    throw new Error("VOS request timed out");
  })]);

  async function getPlatform() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (window.vos_platform?.api?.v1000?.oauth2?.authorize) return window.vos_platform;
      await sleep(100);
    }
    throw new Error("Open OpenChamber from VOS / 请从 VOS 打开 OpenChamber");
  }

  let signingIn;
  let refreshTimer;
  let changingUser = false;
  function signIn(refresh = false) {
    if (signingIn) return signingIn;
    signingIn = (async () => {
      const platform = await getPlatform();
      const oauth = platform.api.v1000.oauth2;
      const verifier = rand();
      const state = rand();
      const challenge = b64(await sha256Bytes(new TextEncoder().encode(verifier)));
      const authorized = await bounded(oauth.authorize({
        client_id: clientId, response_type: "code", scope: "openid profile email",
        state, nonce: rand(), code_challenge: challenge, code_challenge_method: "S256",
      }));
      if (authorized?.state !== state || !authorized.code) throw new Error("VOS authorization failed");
      const tokens = await bounded(oauth.token({
        grant_type: "authorization_code", code: authorized.code, code_verifier: verifier, client_id: clientId,
      }));
      if (!tokens?.access_token) throw new Error("VOS did not return an access token");
      const response = await fetch(`${base}_vos/session`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, expires_in: tokens.expires_in }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`VOS authorization failed (HTTP ${response.status})`);
      const session = await response.json();
      if ((refresh || window.__OPENCHAMBER_VOS_BASE__) && !session.same) {
        location.reload();
        return new Promise(() => {});
      }
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(renew, Math.max(1000, session.expires_in * 500));
    })().finally(() => { signingIn = undefined; });
    return signingIn;
  }

  function renew() {
    if (changingUser) return;
    void signIn(true).catch(() => {
      if (changingUser) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(renew, 15_000);
    });
  }

  window.openchamberVosReady = signIn();
  // Keep a rejection handled until the Web bundle attaches its own handler.
  window.openchamberVosReady.catch(() => {});
  async function reloadForNewAccount() {
    changingUser = true;
    document.documentElement.style.visibility = "hidden";
    try {
      await signingIn?.catch(() => {});
      clearTimeout(refreshTimer);
      await fetch(`${base}_vos/session`, {
        method: "DELETE", signal: AbortSignal.timeout(5_000),
      });
    } finally {
      window.location.reload();
    }
  }

  window.openchamberVosReady.then(async () => {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") renew();
    });
    const platform = await getPlatform();
    function setHostLocale(locale) {
      if (!isString(locale) || !locale) return;
      window.__OPENCHAMBER_HOST_LANGUAGE__ = locale;
      window.dispatchEvent(new Event("openchamber:vos-locale"));
    }
    let localeChanged = false;
    platform.broadcast?.on?.("locale-change", ({ locale }) => {
      localeChanged = true;
      setHostLocale(locale);
    });
    let subject;
    try {
      const state = await bounded(platform.getState?.() ?? Promise.resolve(null));
      subject = state?.user?.sub;
      if (!localeChanged) setHostLocale(state?.locale);
    } catch {
      // A later user-change event can still invalidate this browser session.
    }
    platform.broadcast?.on?.("user-change", ({ user }) => {
      if (changingUser || (user && user.sub === subject)) return;
      void reloadForNewAccount().catch(() => {});
    });
  }).catch(() => {});
})();
