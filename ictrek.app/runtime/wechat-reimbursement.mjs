import { mkdir, mkdtemp, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isString } from "./json-types.mjs";
import { downloadWechatMaterial, MAX_WECHAT_FILE_BYTES } from "./wechat-files.mjs";

export function reimbursementCommand(text) {
  const command = /^\/(?:报销|報銷|reimburse)(?=$|[\s：:，,])[\s：:，,]*/iu.exec(text);
  return command ? text.slice(command[0].length).trim() : undefined;
}

export function confirmsReimbursement(text) {
  return /^(?:确认出单|確認出單|confirm export)[\s。.!！]*$/iu.test(text);
}

export async function newReimbursementDirectory(workspace) {
  const root = join(workspace, "wechat-reimbursements");
  await mkdir(root, { recursive: true, mode: 0o700 });
  if (await realpath(root) !== root) throw new Error("Invalid WeChat reimbursement directory");
  return mkdtemp(join(root, "report-"));
}

export async function activeReimbursement(file, connection, workspace) {
  try {
    const state = JSON.parse(await readFile(file, "utf8"));
    if (state.connection !== connection || !isString(state.id) ||
        !isString(state.directory) || !/^report-[a-z0-9]+$/iu.test(basename(state.directory)) ||
        state.directory !== join(workspace, "wechat-reimbursements", basename(state.directory)) ||
        await realpath(state.directory) !== state.directory) return;
    return { id: state.id, directory: state.directory };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export async function saveReimbursement(file, connection, flow) {
  await writeFile(`${file}.tmp`, JSON.stringify({ connection, ...flow }), { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

export async function receiveReimbursementMaterials(workspace, materials = []) {
  const paths = [];
  let failed = 0;
  if (!materials.length) return { paths, failed };
  const inbox = join(workspace, "reimbursements", ".wechat-inbox");
  await mkdir(inbox, { recursive: true, mode: 0o700 });
  if (await realpath(inbox) !== inbox) throw new Error("Invalid reimbursement inbox");
  const batch = await mkdtemp(join(inbox, "batch-"));
  for (const [index, material] of materials.entries()) {
    try {
      const data = await downloadWechatMaterial(material);
      const name = basename(String(material.name)).replace(/[^\p{L}\p{N}._ -]/gu, "_").trim().slice(-100);
      const path = join(batch, `${index + 1}-${name || "attachment"}`);
      await writeFile(path, data, { flag: "wx", mode: 0o600 });
      paths.push(path);
    } catch {
      failed += 1;
    }
  }
  return { paths, failed };
}

export async function reimbursementExports(workspace, result) {
  const approved = [];
  const seen = new Set();
  let oversized = false;
  for (const [, target] of result.matchAll(/\]\(<?([^\n)]+?\.\b(?:xlsx|zip))>?\)/giu)) {
    try {
      const decoded = decodeURIComponent(target).replace(/^file:\/\//u, "");
      const path = isAbsolute(decoded) ? resolve(decoded) : resolve(workspace, decoded);
      const [root, report, out, name, extra] = relative(workspace, path).split(sep);
      if (root !== "reimbursements" || !report || report.startsWith(".") || out !== "out" || !name || extra ||
          seen.has(path) || await realpath(path) !== path) continue;
      const manifestPath = join(workspace, root, report, "manifest.json");
      if (await realpath(manifestPath) !== manifestPath) continue;
      const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
      const output = `out/${name}`;
      if (manifest.status !== "filled" || !manifest.exports?.some(item => item.path === output || item.zip_path === output)) continue;
      const info = await stat(path);
      if (!info.isFile() || !info.size) continue;
      seen.add(path);
      if (info.size > MAX_WECHAT_FILE_BYTES) {
        oversized = true;
        continue;
      }
      approved.push({ name, data: await readFile(path) });
      if (approved.length === 2) break;
    } catch { /* Unavailable or unrelated paths are not eligible for delivery. */ }
  }
  return { approved, oversized };
}
