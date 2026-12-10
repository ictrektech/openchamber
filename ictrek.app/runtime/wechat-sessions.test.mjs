import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import test from "node:test";
import {
  addWechatSession, currentWechatSession, readWechatSessions, wechatSessionIndexFile, wechatSessionOwner, wechatSessionCommand,
  wechatSessionList, wechatSessionOverview, writeWechatSessions,
} from "./wechat-sessions.mjs";

test("WeChat commands switch by number and keep prior reimbursements scoped to their binding", async () => {
  assert.deepEqual(wechatSessionCommand("/切换 1"), { action: "switch", number: 1 });
  assert.deepEqual(wechatSessionCommand("/new"), { action: "new" });
  assert.equal(wechatSessionCommand("/切换 0"), undefined);
  const home = await mkdtemp(`${tmpdir()}/oc-wechat-sessions-`);
  try {
    const settings = { enabled: true, token: "fixture", appId: "bot", sender: "user" };
    const replacement = { ...settings, token: "replacement" };
    const differentSender = { ...settings, sender: "other-user" };
    const file = wechatSessionIndexFile(home, wechatSessionOwner(settings));
    const legacy = { id: "ses_old", directory: "/old" };
    const connection = wechatSessionOwner(settings);
    const state = await readWechatSessions(file, connection, legacy);
    assert.equal(currentWechatSession(state).id, legacy.id);
    const added = addWechatSession(state, { id: "ses_new", directory: "/new", reimbursement: false });
    assert.equal(added.number, 2);
    assert.match(wechatSessionList(state), /微信聊天（当前）/u);
    await writeWechatSessions(file, state);
    assert.equal((await wechatSessionOverview(home, settings)).length, 2);
    assert.equal((await wechatSessionOverview(home, replacement)).length, 2);
    assert.deepEqual(await wechatSessionOverview(home, differentSender), []);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});
