import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { downloadWechatMaterial, reimbursementMaterials, uploadWechatFile } from "./wechat-files.mjs";
import {
  activeReimbursement, confirmsReimbursement, newReimbursementDirectory, reimbursementCommand,
  reimbursementExports, saveReimbursement,
} from "./wechat-reimbursement.mjs";

test("WeChat slash command keeps report details and requires explicit export confirmation", () => {
  assert.equal(reimbursementCommand("/报销"), "");
  assert.equal(reimbursementCommand("/报销：报销人测试用户"), "报销人测试用户");
  assert.equal(reimbursementCommand("/报销说明"), undefined);
  assert.equal(reimbursementCommand("/reimburse applicant"), "applicant");
  assert.equal(confirmsReimbursement("发完了"), false);
  assert.equal(confirmsReimbursement("别确认出单"), false);
  assert.equal(confirmsReimbursement("确认出单。"), true);
});

test("only the active WeChat report may deliver manifest-listed files", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "wechat-reimbursement-"));
  try {
    const directory = await newReimbursementDirectory(workspace);
    const checkpoint = join(workspace, "state.json");
    await saveReimbursement(checkpoint, "sender", { id: "session", directory });
    assert.deepEqual(await activeReimbursement(checkpoint, "sender", workspace), { id: "session", directory });
    assert.equal(await activeReimbursement(checkpoint, "replacement", workspace), undefined);
    const report = join(directory, "reimbursements", "report");
    const out = join(report, "out");
    await mkdir(out, { recursive: true });
    const other = join(workspace, "other.xlsx");
    await writeFile(other, "private");
    await writeFile(join(out, "sample file.xlsx"), "test");
    await symlink(other, join(out, "alias.zip"));
    await writeFile(join(out, "unlisted.zip"), "test");
    await writeFile(join(report, "manifest.json"), JSON.stringify({
      status: "filled", exports: [{ path: "out/sample file.xlsx", zip_path: "out/alias.zip" }],
    }));
    const result = `[表格](<${out}/sample file.xlsx>) [链接](${out}/alias.zip) [其他](${other}) [未知](${out}/unlisted.zip)`;
    assert.deepEqual(await reimbursementExports(directory, result), {
      approved: [{ name: "sample file.xlsx", data: Buffer.from("test") }],
      oversized: false,
    });
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("WeChat receives encrypted and plaintext images and sends native file media", async (t) => {
  const original = Buffer.from("fixture");
  const key = Buffer.alloc(16, 1);
  const cipher = createCipheriv("aes-128-ecb", key, null);
  const encrypted = Buffer.concat([cipher.update(original), cipher.final()]);
  let uploadKey;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "error");
    if (url.pathname.endsWith("/upload")) {
      const decipher = createDecipheriv("aes-128-ecb", uploadKey, null);
      assert.deepEqual(Buffer.concat([decipher.update(options.body), decipher.final()]), original);
      return new Response("", { headers: { "x-encrypted-param": "uploaded" } });
    }
    return new Response(url.searchParams.get("encrypted_query_param") === "raw" ? original : encrypted);
  });
  const materials = reimbursementMaterials([
    { type: 2, image_item: { aeskey: key.toString("hex"), media: { encrypt_query_param: "encrypted" } } },
    { type: 2, image_item: { media: { encrypt_query_param: "raw" } } },
    { type: 4, file_item: { file_name: "invoice.pdf", media: { encrypt_query_param: "no-key" } } },
  ]);
  assert.equal(materials.length, 2);
  for (const material of materials) assert.deepEqual(await downloadWechatMaterial(material), original);
  const result = await uploadWechatFile({ name: "sample.xlsx", data: original }, "linked-user", async (request) => {
    assert.equal(request.to_user_id, "linked-user");
    assert.equal(request.media_type, 3);
    uploadKey = Buffer.from(request.aeskey, "hex");
    return { upload_param: "parameter" };
  });
  assert.equal(result.file_item.file_name, "sample.xlsx");
  assert.equal(result.file_item.media.encrypt_query_param, "uploaded");
  await assert.rejects(downloadWechatMaterial({ location: "https://example.org/invoice" }), /Invalid WeChat media URL/);
});
