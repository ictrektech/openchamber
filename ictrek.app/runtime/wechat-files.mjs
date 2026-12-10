import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { isString } from "./json-types.mjs";

export const MAX_WECHAT_FILE_BYTES = 10 * 1024 * 1024;
const cdn = "https://novac2c.cdn.weixin.qq.com/c2c";

function mediaUrl(location) {
  const url = new URL(location);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".weixin.qq.com") ||
      url.username || url.password || url.port) {
    throw new Error("Invalid WeChat media URL");
  }
  return url;
}

export function reimbursementMaterials(items) {
  return (items ?? []).flatMap((item, index) => {
    const image = item?.type === 2 ? item.image_item : undefined;
    const file = item?.type === 4 ? item.file_item : undefined;
    const media = image ?? file;
    if (!media) return [];
    const source = media.media ?? media;
    const key = image?.aeskey || source.aes_key || media.aes_key;
    const reference = source.encrypt_query_param;
    const location = source.full_url ?? source.download_url;
    if ((!image && !isString(key)) || !(isString(reference) || isString(location))) return [];
    const name = file?.file_name ?? file?.filename ?? `微信图片-${index + 1}.jpg`;
    return [{ name, key, reference, location }];
  }).slice(0, 20);
}

export async function downloadWechatMaterial(material) {
  const location = mediaUrl(material.location || `${cdn}/download`);
  if (!material.location) location.searchParams.set("encrypted_query_param", material.reference);
  let key;
  if (material.key) {
    const raw = /^[a-f0-9]{32}$/i.test(material.key) ? Buffer.from(material.key, "hex") : Buffer.from(material.key, "base64");
    key = raw.length === 16 ? raw : Buffer.from(raw.toString(), "hex");
    if (key.length !== 16) throw new Error("Invalid WeChat media key");
  }
  const response = await fetch(location, { redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!response.ok || !response.body) throw new Error("Could not download WeChat material");
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > MAX_WECHAT_FILE_BYTES + (key ? 16 : 0)) throw new Error("WeChat material exceeds the file limit");
    chunks.push(chunk);
  }
  const ciphertext = Buffer.concat(chunks);
  if (!key) return ciphertext;
  const cipher = createDecipheriv("aes-128-ecb", key, null);
  const data = Buffer.concat([cipher.update(ciphertext), cipher.final()]);
  if (!data.length || data.length > MAX_WECHAT_FILE_BYTES) throw new Error("Invalid WeChat material size");
  return data;
}

export async function uploadWechatFile({ name, data }, recipient, request) {
  if (data.length === 0 || data.length > MAX_WECHAT_FILE_BYTES) throw new Error("WeChat file exceeds the file limit");
  const key = randomBytes(16);
  const filekey = randomBytes(16).toString("hex");
  const cipher = createCipheriv("aes-128-ecb", key, null);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const result = await request({
    filekey, media_type: 3, to_user_id: recipient, rawsize: data.length,
    rawfilemd5: createHash("md5").update(data).digest("hex"),
    filesize: encrypted.length, no_need_thumb: true, aeskey: key.toString("hex"),
  });
  if (!result.upload_full_url && !result.upload_param) throw new Error("WeChat did not supply an upload location");
  const url = mediaUrl(result.upload_full_url || `${cdn}/upload`);
  if (!result.upload_full_url) {
    url.searchParams.set("encrypted_query_param", result.upload_param);
    url.searchParams.set("filekey", filekey);
  }
  const response = await fetch(url, {
    method: "POST", redirect: "error", headers: { "content-type": "application/octet-stream" },
    signal: AbortSignal.timeout(30_000), body: encrypted,
  });
  const reference = response.headers.get("x-encrypted-param");
  await response.body?.cancel();
  if (response.status !== 200 || !reference) throw new Error("WeChat file upload failed");
  return {
    type: 4, file_item: {
      file_name: name, len: String(data.length),
      media: { encrypt_query_param: reference, aes_key: Buffer.from(key.toString("hex")).toString("base64"), encrypt_type: 1 },
    },
  };
}
