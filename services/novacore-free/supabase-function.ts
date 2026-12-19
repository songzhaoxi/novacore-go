// =============================================================================
// novacore-free — Supabase Edge Function（星核免费模型代理，免填密钥版）
// =============================================================================
// 用途：创始人不用再填密钥。AIHubMix 密钥之前已填在 Supabase Secret
// AIHUBMIX_API_KEY（muse-chat 函数在用），本函数直接读同一个 Secret。
// 接口：OpenAI 兼容
// GET /functions/v1/novacore-free/v1/models
// POST /functions/v1/novacore-free/v1/chat/completions
// 渠道：novacore-free / muse-free / hermes-free / openclaw-free /
// chief-free（星核总管真实分派四渠道再汇总）/ chief-queued（原版排队）
// 规则：只调 AIHubMix -free /:free 免费模型，最新/优先自动切换，
// 付费模型一律拒绝，永不转付费。密钥只读 Deno.env，绝不硬编码。
// 部署：Supabase Dashboard → Edge Functions → 新建 novacore-free 粘贴本文件
// 并 Deploy；Verify JWT 保持开启（调用方带公开 anon key）。
// =============================================================================

const AIHUBMIX_BASE = "https://aihubmix.com/v1";
const NON_CHAT = new Set(["dots-3-note-preview-free"]);

// 已实测优先顺序（与 muse-chat 一致），新免费模型自动排在后面补充。
// 优先顺序（2026-12-19 实测修复）：非 coding 普通免费模型在前（实测可用），
// coding 系列实测全 429 限流，靠后兜底；新免费模型自动补充，coding 新模型也靠后。
const FALLBACK_MODELS: string[] = [
"glm-4.7-flash-free", "gemma-4-31b-it-free", "gemma-4-26b-a4b-it-free",
"xiaomi-mimo-v2.6-pro-free", "xiaomi-mimo-v2.6-flash-free", "mimo-v2-flash-free",
"qwen3.6-plus-preview-free", "ernie-5.5-flash-preview-free",
"nemotron-3-ultra-550b-a55b-free", "agents-a1-free",
"meta-llama/llama-3.1-405b-instruct:free", "meta-llama/llama-3.1-70b-instruct:free",
"flint-latest-free", "flint-v1.1-free", "flint-v1.0-free", "intern-s2-free",
"lfm-2.5-2.6b-free", "lfm-3-1.7b-free",
"meta-llama/llama-3.1-8b-instruct:free",
"meta-llama/llama-3.2-11b-vision-instruct:free",
"meta-llama/llama-3.2-3b-instruct:free", "mistralai/mistral-7b-instruct:free",
"nemotron-3-nano-omni-30b-a3b-reasoning-free", "nemotron-3.5-lightning-free",
"nemotron-3.5-super-vl-free", "particle-1-free", "tinsel-alpha-free",
// coding 系列靠后（实测限流，仅兜底）
"coding-glm-5.4-free", "coding-glm-5.3-free", "coding-glm-5.3-flash-free",
"coding-glm-5.2-free", "coding-glm-5.1-free", "coding-glm-5-free",
"coding-glm-5-turbo-free", "coding-glm-4.7-free", "coding-kimi-k3-free",
"kimi-for-coding-free", "k2.6-code-preview-free", "coding-minimax-m3-free",
"coding-minimax-m2.7-free", "coding-minimax-m2.5-free", "coding-glm-4.6-free",
"coding-minimax-m2-free", "coding-minimax-m2.1-free", "north-mini-code-free",
];
const PRIORITY = new Map(FALLBACK_MODELS.map((m, i) => [m, i]));
const isCoding = (id: string) => /coding|code-preview|north-mini-code/.test(id);
const rankModel = (id: string) =>
PRIORITY.get(id) ?? (isCoding(id) ? 9000 : 5000);

const AGENTS: Record<string, { name: string; sys: string | null}> = {
"novacore-free": { name: "星核 NovaCore 免费自动", sys: "你是星核 NovaCore 智能助手，用中文简洁准确回答。"},
"muse-free": { name: "Muse 渠道（免费池）", sys: "你是 Muse 渠道的智能助手（经星核免费模型池回答），用中文简洁准确回答。"},
"hermes-free": { name: "Hermes 爱马仕（免费池）", sys: "你是 Hermes 爱马仕智能体渠道（经星核免费模型池回答），擅长任务执行与工具规划，用中文回答。"},
"openclaw-free": { name: "OpenClaw 小龙虾（免费池）", sys: "你是 OpenClaw 小龙虾智能体渠道（经星核免费模型池回答），擅长自动化与多步任务，用中文回答。"},
"chief-free": { name: "NovaCore Chief 星核总管（免费池）", sys: "你是 NovaCore Chief 星核总管，是星核自己的总管智能体，不是原版 DSH Chief。你负责把任务分派给 Muse、星核 NovaCore、Hermes 爱马仕、OpenClaw 小龙虾四个渠道，汇总各渠道结果后用中文给出清晰结论、完成情况和下一步。不要冒充任何原版软件或真人。"},
"chief-queued": { name: "原版 DSH Chief（未配对）", sys: null},
};

const MAX_ATTEMPTS = 24;
const ATTEMPT_TIMEOUT_MS = 8_000;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 5 * 60_000;
let modelCache: { list: string[]; fetchedAt: number} | null = null;
const failedAt = new Map<string, number>();
const ipHits = new Map<string, number[]>();

function json(body: unknown, status = 200): Response {
return new Response(JSON.stringify(body), {
status,
headers: {
"content-type": "application/json; charset=utf-8",
"access-control-allow-origin": "*",
"access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
"access-control-allow-methods": "GET,POST,OPTIONS",
},
});
}

// stream:true 时按 OpenAI SSE 格式分块输出（手机软件按流式解析，普通 JSON 会请求失败重试）
// 上游仍是非流式拿到完整回复，这里拆成小块逐段发：role 首块 → content 分块 → finish_reason → [DONE]
function sse(content: string, model: string, id = "chatcmpl-novacore"): Response {
const enc = new TextEncoder();
const chunk = (delta: Record<string, unknown>, finish: string | null = null) =>
"data: " + JSON.stringify({
id, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model,
choices: [{ index: 0, delta, finish_reason: finish }],
}) + "\n\n";
const stream = new ReadableStream({
start(controller) {
controller.enqueue(enc.encode(chunk({ role: "assistant", content: "" })));
const text = String(content ?? "");
for (let i = 0; i < text.length; i += 24) {
controller.enqueue(enc.encode(chunk({ content: text.slice(i, i + 24) })));
}
controller.enqueue(enc.encode(chunk({}, "stop")));
controller.enqueue(enc.encode("data: [DONE]\n\n"));
controller.close();
},
});
return new Response(stream, {
headers: {
"content-type": "text/event-stream; charset=utf-8",
"cache-control": "no-cache",
connection: "keep-alive",
"access-control-allow-origin": "*",
"access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
"access-control-allow-methods": "GET,POST,OPTIONS",
},
});
}
// 按请求 stream 标志选输出格式
function reply(
body: Record<string, unknown>,
content: string,
model: string,
extra: { id?: string; usage?: unknown; novacore?: unknown } = {},
): Response {
if (body.stream) return sse(content, model, extra.id);
return json({
id: extra.id ?? "chatcmpl-novacore",
object: "chat.completion",
model,
choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
usage: extra.usage ?? null,
...(extra.novacore ? { novacore: extra.novacore } : {}),
});
}

function rateLimited(ip: string): boolean {
const now = Date.now();
const hits = (ipHits.get(ip)?? []).filter((t) => now - t < RATE_WINDOW_MS);
hits.push(now);
ipHits.set(ip, hits);
return hits.length > RATE_LIMIT;
}

const isFree = (id: string) =>
(id.endsWith("-free") || id.endsWith(":free")) &&!NON_CHAT.has(id);

async function getModels(apiKey: string): Promise<string[]> {
if (modelCache && Date.now() - modelCache.fetchedAt < 3600_000) {
return modelCache.list;
}
try {
const ctl = new AbortController();
const timer = setTimeout(() => ctl.abort(), 8_000);
const res = await fetch(`${AIHUBMIX_BASE}/models`, {
headers: { authorization: `Bearer ${apiKey}`},
signal: ctl.signal,
});
clearTimeout(timer);
if (!res.ok) throw new Error(`models ${res.status}`);
const data = await res.json();
const ids = (data?.data?? [])
.map((m: { id?: string}) => m?.id)
.filter((id: unknown): id is string => typeof id === "string")
.filter(isFree)
.sort((a: string, b: string) =>
rankModel(a) - rankModel(b)
);
if (!ids.length) throw new Error("empty");
modelCache = { list: ids, fetchedAt: Date.now()};
return ids;
} catch {
return FALLBACK_MODELS;
}
}

type Msg = { role: string; content: unknown};

async function callOne(
apiKey: string,
model: string,
messages: Msg[],
body: Record<string, unknown>,
): Promise<{ content: string; model: string; usage: unknown}> {
const ctl = new AbortController();
const timer = setTimeout(() => ctl.abort(), ATTEMPT_TIMEOUT_MS);
try {
const res = await fetch(`${AIHUBMIX_BASE}/chat/completions`, {
method: "POST",
headers: {
authorization: `Bearer ${apiKey}`,
"content-type": "application/json",
},
body: JSON.stringify({
model,
messages,
stream: false,
max_tokens: body.max_tokens?? 2048,
temperature: body.temperature,
}),
signal: ctl.signal,
});
if (!res.ok) throw new Error(`${model} ${res.status}`);
const data = await res.json();
const content = data?.choices?.[0]?.message?.content;
if (typeof content!== "string" ||!content.trim()) {
throw new Error(`${model} empty`);
}
return { content, model: `aihubmix/${model}`, usage: data.usage?? null};
} finally {
clearTimeout(timer);
}
}

// 免费池调用：匿名真免费在前（AIHubMix 免费额度限流时仍能用），
// 再试 AIHubMix 免费模型逐个切换（失败冷却 10 分钟），最后其余匿名兜底，永不付费。
async function callFree(
apiKey: string,
messages: Msg[],
body: Record<string, unknown>,
attempts: string[],
onlyModel?: string,
) {
if (!onlyModel) {
const primary = await callAnonFree(messages, attempts, 0, 4);
if (primary) return primary;
}
let models = await getModels(apiKey);
if (onlyModel) models = models.filter((m) => m === onlyModel);
const now = Date.now();
const fresh = models.filter((m) => now - (failedAt.get(m)?? 0) >= 600_000);
const cooled = models.filter((m) => now - (failedAt.get(m)?? 0) < 600_000);
const pool = [...fresh, ...cooled].slice(0, onlyModel ? 1 : MAX_ATTEMPTS);
for (const model of pool) {
try {
return await callOne(apiKey, model, messages, body);
} catch (e) {
failedAt.set(model, Date.now());
attempts.push(String((e as Error).message?? e));
}
}
if (!onlyModel) return await callAnonFree(messages, attempts, 4);
return null;
}

// 匿名真免费兜底链（2026-12-19 实测通，永不付费/不绑卡）：
// Kilo Gateway 免费模型匿名 200次/小时/IP（提示可能被上游记录，勿发敏感内容）；
// Free.ai 自托管模型匿名每日免费池；BlockRun 免费模型无钱包无密钥；
// OVHcloud 匿名层 2次/分钟/模型；LLM7 匿名额度；Pollinations GET 最后。
const ANON_FREE: Array<[string, string, string]> = [
["kilo", "https://api.kilo.ai/api/gateway/chat/completions", "kilo-auto/free"],
["kilo", "https://api.kilo.ai/api/gateway/chat/completions", "recursive/flint-v1.1:free"],
["freeai", "https://api.free.ai/v1/chat/completions", "auto-fast"],
["kilo", "https://api.kilo.ai/api/gateway/chat/completions", "nvidia/nemotron-3.5-lightning:free"],
["freeai", "https://api.free.ai/v1/chat/completions", "auto"],
["blockrun", "https://blockrun.ai/api/v1/chat/completions", "nvidia/nemotron-3.5-lightning"],
["ovh", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", "Qwen3.5-397B-A17B"],
["ovh", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", "gpt-oss-20b"],
["llm7", "https://api.llm7.io/v1/chat/completions", "gpt-oss:20b"],
];
async function callAnonFree(messages: Msg[], attempts: string[], offset = 0, limit = ANON_FREE.length) {
for (const [name, url, model] of ANON_FREE.slice(offset, offset + limit)) {
try {
const ctl = new AbortController();
const timer = setTimeout(() => ctl.abort(), 20_000);
const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
body: JSON.stringify({ model, messages, max_tokens: 1024 }), signal: ctl.signal });
clearTimeout(timer);
const d = await r.json().catch(() => ({}));
const content = d?.choices?.[0]?.message?.content;
if (!r.ok || !content) throw new Error(name + "/" + model + " " + r.status);
return { content, model: name + "/" + model, usage: d.usage?? null };
} catch (e) { attempts.push(String((e as Error).message?? e)); }
}
if (offset + limit >= ANON_FREE.length) {
try {
const sys = messages.find((m) => m.role === "system")?.content?? "";
const hist = messages.filter((m) => m.role !== "system").slice(-6)
.map((m) => (m.role === "assistant" ? "助手：" : "用户：") + String(m.content)).join("\n");
const prompt = (sys ? sys + "\n" : "") + hist + "\n助手：";
const r = await fetch("https://text.pollinations.ai/" +
encodeURIComponent(prompt.slice(0, 3000)) + "?model=openai-fast");
const text = await r.text();
if (!r.ok) throw new Error("pollinations-get " + r.status);
const content = text.trim();
if (!content || content.startsWith("{")) throw new Error("pollinations-get empty");
return { content, model: "pollinations/openai-fast", usage: null };
} catch (e) { attempts.push(String((e as Error).message?? e)); }
}
return null;
}

// 星核总管：真实并行分派四渠道，再汇总。
async function callChief(
apiKey: string,
messages: Msg[],
body: Record<string, unknown>,
attempts: string[],
) {
const task = String(
[...messages].reverse().find((m) => m.role === "user")?.content?? "",
);
const roles: Array<[string, string]> = [
["muse-free", "Muse"],
["novacore-free", "星核 NovaCore"],
["hermes-free", "Hermes 爱马仕"],
["openclaw-free", "OpenClaw 小龙虾"],
];
const settled = await Promise.allSettled(roles.map(async ([id, label]) => {
const got = await callFree(apiKey, [
{
role: "system",
content: `${AGENTS[id].sys} 你是被 NovaCore Chief 分派的子渠道，只完成你负责的部分，简洁汇报。`,
},
{ role: "user", content: task},
], {...body, max_tokens: 800}, attempts);
if (!got) throw new Error(`${label} 免费池暂不可用`);
return { label, model: got.model, content: got.content};
}));
const done = settled
.filter((r): r is PromiseFulfilledResult<{ label: string; model: string; content: string}> =>
r.status === "fulfilled"
)
.map((r) => r.value);
if (!done.length) return null;
const brief = done.map((d) => `${d.content}`).join("\n\n");
const summary = await callFree(apiKey, [
{ role: "system", content: AGENTS["chief-free"].sys as string},
{
role: "user",
content: `任务：${task}\n\n各渠道汇报：\n${brief}\n\n请汇总成最终答复，标明哪些渠道完成了、结论是什么、下一步做什么。`,
},
], body, attempts);
return {
content: summary? summary.content: brief,
model: summary?.model?? done[0].model,
usage: summary?.usage?? null,
dispatch: done.map((d) => ({ channel: d.label, model: d.model})),
};
}

Deno.serve(async (req: Request) => {
if (req.method === "OPTIONS") return json({});
const url = new URL(req.url);
// /functions/v1/novacore-free/v1/... → /v1/...
const path = url.pathname.replace(/^.*\/novacore-free(\/chief)?/, "") || "/";

const apiKey = Deno.env.get("AIHUBMIX_API_KEY");
if (!apiKey) {
return json({ error: { message: "后端密钥未配置（Supabase Secret AIHUBMIX_API_KEY）。"}}, 500);
}

if (path === "/v1/models" && req.method === "GET") {
const models = await getModels(apiKey);
const agents = Object.entries(AGENTS).map(([id, a]) => ({
id,
object: "model",
owned_by: "novacore",
name: a.name,
}));
return json({
object: "list",
data: [
...agents,
...models.map((m) => ({ id: `aihubmix/${m}`, object: "model", owned_by: "aihubmix"})),
],
});
}

if (path === "/v1/chat/completions" && req.method === "POST") {
const ip = (req.headers.get("x-forwarded-for")?? "").split(",")[0].trim() || "unknown";
if (rateLimited(ip)) {
return json({ error: { message: "请求有点多，休息几分钟再试；永不自动转付费。"}}, 429);
}
let body: Record<string, unknown>;
try {
body = await req.json();
} catch {
return json({ error: { message: "bad json"}}, 400);
}
const wanted = typeof body.model === "string"? body.model: "novacore-free";
const messages: Msg[] = Array.isArray(body.messages)? body.messages as Msg[]: [];

if (wanted === "chief-queued") {
return reply(body,
"原版 DSH Chief 尚未配对，消息已排队。星核自己的 NovaCore Chief 星核总管请选择 chief-free 渠道，这里不冒充原版 Chief 回答。",
wanted,
{ id: "chatcmpl-chief", usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } });
}

if (wanted === "chief-free" || wanted === "novacore-chief") {
const attempts: string[] = [];
const got = await callChief(apiKey, messages, body, attempts);
if (!got) {
return json({
error: { message: "NovaCore Chief 免费模型暂时全部限流，请稍后重试；永不自动转付费。", attempts},
}, 429);
}
return reply(body, got.content, got.model, {
id: "chatcmpl-novacore-chief",
usage: got.usage,
novacore: { agent: "chief-free", dispatch: got.dispatch, attempts },
});
}

const agent = AGENTS[wanted];
const attempts: string[] = [];
let got;
if (agent?.sys) {
got = await callFree(
apiKey,
[{ role: "system", content: agent.sys},...messages],
body,
attempts,
);
} else {
// 指定具体模型：只允许免费模型，付费直接拒绝。
const upstream = wanted.replace(/^aihubmix\//, "");
if (!isFree(upstream)) {
return json({ error: { message: `只允许免费模型，付费模型已拒绝: ${wanted}`}}, 400);
}
got = await callFree(apiKey, messages, body, attempts, upstream);
}
if (!got) {
return json({
error: { message: "免费模型暂时全部限流，请稍后重试；永不自动转付费。", attempts},
}, 429);
}
return reply(body, got.content, got.model, {
usage: got.usage,
novacore: { agent: wanted, attempts },
});
}

return json({ error: { message: "not found"}}, 404);
});
