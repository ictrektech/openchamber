import { isObject, isString } from "./json-types.mjs";
const normalized = value => String(value).trim().toLowerCase().replace(/^\/?(?:v1\/)?/, '').replaceAll('-', '_');

/** Model kinds that cannot serve a Session request. */
const NON_CHAT_KINDS = new Set(['embedding', 'rerank', 'tts', 'asr', 'ocr', 'image_generation', 'video_structure', 'decision']);

export function schedulerAsrModels(payload) {
  if (!payload || !Array.isArray(payload.models)) throw new Error('Invalid V-Scheduler model catalog');
  const models = new Map();
  for (const row of payload.models) {
    if (!row || !isObject(row)) continue;
    const endpoints = Array.isArray(row.endpoints) ? row.endpoints.map(normalized) : [];
    const capabilities = Array.isArray(row.capabilities) ? row.capabilities.map(normalized) : [];
    if (!endpoints.includes('audio/transcriptions')
      && (endpoints.length || ![normalized(row.kind), ...capabilities].some(kind =>
        ['asr', 'transcription', 'transcriptions', 'audio/transcriptions'].includes(kind)))) continue;
    const id = row.qualified ?? row.id;
    if (!isString(id) || !id) continue;
    models.set(id, { id, name: isString(row.name) && row.name ? row.name : id });
  }
  return [...models.values()];
}

/** Select a supported wire API from declared endpoints, then capabilities. */
export function schedulerModels(payload) {
  if (!payload || !Array.isArray(payload.models)) throw new Error('Invalid V-Scheduler model catalog');
  return payload.models.flatMap(row => {
    const endpoints = (row.endpoints ?? []).map(normalized);
    const capabilities = (row.capabilities ?? []).map(normalized);
    const kind = normalized(row.kind);
    // OCR, embedding, rerank, speech and media models belong to their own
    // settings; the conversation model picker must not offer them.
    if (NON_CHAT_KINDS.has(kind)) return [];
    const upstream = `${row.upstream_id ?? ''} ${row.upstream_name ?? ''} ${row.upstream_source ?? ''}`.toLowerCase();
    if (upstream.includes('v-lens') || upstream.includes('ocr')) return [];
    if (capabilities.includes('ocr') || endpoints.includes('ocr')) return [];
    let api;
    if (endpoints.some(e => ['chat', 'chat/completions', 'chat_completions'].includes(e))) api = 'openai-chat-completions';
    else if (endpoints.some(e => ['responses', 'response'].includes(e))) api = 'openai-responses';
    else if (endpoints.some(e => ['messages', 'message', 'anthropic_messages', 'anthropic/messages'].includes(e))) api = 'anthropic-messages';
    else if (!endpoints.length && (capabilities.some(c => ['chat', 'completion', 'completions', 'generate', 'generation', 'tools', 'thinking'].includes(c))
      || !capabilities.length && ['chat', 'completion', 'completions'].includes(normalized(row.kind)))) api = 'openai-chat-completions';
    // An upstream-routed model of undeclared kind is still a chat model: the
    // scheduler answers it through its upstream, so inference works even
    // though neither endpoints nor capabilities say anything usable.
    else if (!endpoints.length && !capabilities.length && normalized(row.kind) === 'unknown' && row.upstream_id) api = 'openai-chat-completions';
    const id = row.qualified ?? row.id;
    if (!api || !isString(id) || !id) return [];
    return [{ id, name: row.name ?? id, api, vision: capabilities.includes('vision') }];
  });
}
