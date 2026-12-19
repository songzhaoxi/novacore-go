// =============================================================================
// novacore-free — Supabase Edge Function（星核免费模型代理，免填密钥版） NOVACORE_FREE_FULL_2026_12_20_9
// =============================================================================
// 用途：创始人不用再填密钥。全部密钥只放 Supabase Secret，本函数只读
// Deno.env：AIHUBMIX_API_KEY / ZHIPU_API_KEY（智谱）/ GEMINI_API_KEY /
// GROQ_API_KEY / SILICONFLOW_API_KEY（硅基流动）/ NVIDIA_API_KEY（英伟达）/
// MODELSCOPE_API_KEY（魔搭 ModelScope）。
// 未配置的渠道自动跳过，绝不硬编码、绝不显示密钥。
// 接口：OpenAI 兼容
// GET /functions/v1/novacore-free/v1/models
// POST /functions/v1/novacore-free/v1/chat/completions
// 渠道：novacore-free / muse-free / hermes-free / openclaw-free /
// chief-free（星核总管真实分派四渠道再汇总）/ chief-queued（原版排队）
// 规则：只调免费白名单模型（AIHubMix -free/:free + 智谱/Gemini/Groq/
// 硅基流动/NVIDIA/魔搭免费型白名单），限流自动切换，付费模型一律拒绝，永不转付费。
// Gemini 免费层内容可能被用于改进产品，勿发敏感内容；其项目结算须保持
// 免费层（不绑卡/不开通结算），Groq 须保持 Free plan 不升级。
// 部署：Supabase Dashboard → Edge Functions → 新建 novacore-free 粘贴本文件
// 并 Deploy；Verify JWT 保持开启（调用方带公开 anon key）。
// =============================================================================

const AIHUBMIX_BASE = "https://aihubmix.com/v1";
const NON_CHAT = new Set(["dots-3-note-preview-free"]);
// Secret 粘贴时可能带首尾空白/换行或引号，Bearer 头带空白会被上游 401 拒绝，统一清洗
const cleanKey = (v: string | undefined) =>
(v ?? "").trim().replace(/^["']|["']$/g, "").trim();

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
"x-novacore-free-build": "2026-12-20.9",
"x-novacore-free-modelscope": "MiniMax-M1-80k,Kimi-K3.1-Pro,DeepSeek-V4.1-Flash-1017,Qwen3.8-27B,DeepSeek-V4.1-Flash-1214",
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
"x-novacore-free-build": "2026-12-20.9",
"x-novacore-free-modelscope": "MiniMax-M1-80k,Kimi-K3.1-Pro,DeepSeek-V4.1-Flash-1017,Qwen3.8-27B,DeepSeek-V4.1-Flash-1214",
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

// 官方免费密钥渠道（2026-12-19 接入代码，密钥只读 Supabase Secret）：
// 白名单只含免费型，名单外一律不调——智谱 glm-4-flashx 是付费型已排除，
// Groq 的 Llama 系列已转企业版已排除，Gemini 只用 Flash/Flash-Lite 免费层。
// 硅基流动只用国内站标免费（价格 0）的对话模型，Pro/ 前缀付费版已排除；
// 名单 2026-12-20 核对官方价格页免费示例与价格 0 记录，价格变化时须复核。
// NVIDIA NIM 只用 build.nvidia.com 标 Free Endpoint 的免费原型模型
// （官方：全部模型免费原型、约 40 次/分钟限流、无按 token 计费；
// 名单 2026-12-20 核对官方 Free Endpoint 目录与各模型页 API 示例，
// 旧 meta/llama-3.3-70b-instruct、qwen/qwen3-next-80b-a3b-instruct 已下线不用；
// 模型有下线日期，下线后须复核更换，名单外一律不调、永不付费）。
// 魔搭 ModelScope 只用真有 provider 支持的对话模型（免费魔粒额度以账号
// 实时规则为准，须绑定已实名阿里云账号；2026-12-20 后端实测：官方目录
// 43 个不等于有 provider，Qwen3.5-27B/35B/122B/397B、DeepSeek-V4.1-Flash、
// DeepSeek-V4-Pro、GLM-5.2、Step-3.7-Flash 上游 400 "has no provider
// supported"，GLM-4.7-Flash 空正文，均已剔除；MiniMax-M1-80k 后端真实
// 回复成功保留首位，其余换 2026-12-19 公开可用名单的 Kimi-K3.1-Pro、
// DeepSeek-V4.1-Flash-1017、Qwen3.8-27B 与最新日期版 DeepSeek-V4.1-
// Flash-1214，部署后逐个实测、无 provider 再剔除；2026-12-20 线上曾出现另一份
// 代码（models 89、魔搭为 Qwen3-32B 等旧名单 upstream_error、MiniMax 被拒），
// 与本地不一致，以本文件白名单为准，响应头 x-novacore-free-modelscope 为指纹验真；名单外一律不调、
// 额度耗尽如实失败自动切换，永不付费）。
// 顺序：智谱+Groq 先行轮换（Chief 并行分派时分散到不同渠道防限流），
// 魔搭+NVIDIA+硅基流动随后轮换、匿名兜底之前；Gemini 每日额度低，放在 AIHubMix 之后兜底。
// 失败冷却 10 分钟自动切换。
const KEY_PROVIDERS = [
{ name: "zhipu", env: "ZHIPU_API_KEY",
url: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
models: ["glm-4-flash", "glm-4.5-flash", "glm-4.6v-flash", "glm-4.1v-thinking-flash"] },
{ name: "groq", env: "GROQ_API_KEY",
url: "https://api.groq.com/openai/v1/chat/completions",
models: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b",
"qwen/qwen3-32b", "llama-3.1-8b-instant"] },
{ name: "siliconflow", env: "SILICONFLOW_API_KEY",
url: "https://api.siliconflow.cn/v1/chat/completions",
models: ["Qwen/Qwen2.5-7B-Instruct", "THUDM/GLM-4-9B-0414",
"deepseek-ai/DeepSeek-R1-0528-Qwen3-8B", "THUDM/GLM-Z1-9B-0414",
"tencent/Hunyuan-MT-7B"] },
{ name: "nvidia", env: "NVIDIA_API_KEY",
url: "https://integrate.api.nvidia.com/v1/chat/completions",
models: ["z-ai/glm-5.3-flash", "nvidia/nemotron-3.5-lightning-30b-a3b",
"minimaxai/minimax-m3.1-flash", "stepfun-ai/step-5-preview",
"nvidia/nemotron-3-ultra-550b-a55b"] },
{ name: "modelscope", env: "MODELSCOPE_API_KEY",
url: "https://api-inference.modelscope.cn/v1/chat/completions",
models: ["MiniMax/MiniMax-M1-80k", "moonshotai/Kimi-K3.1-Pro",
"deepseek-ai/DeepSeek-V4.1-Flash-1017", "Qwen/Qwen3.8-27B",
"deepseek-ai/DeepSeek-V4.1-Flash-1214"] },
{ name: "gemini", env: "GEMINI_API_KEY",
url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
models: ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"] },
];
let keyRotate = 0;
async function callKeyProviders(
messages: Msg[],
body: Record<string, unknown>,
attempts: string[],
names?: string[],
only?: string,
) {
type Cand = { name: string; key: string; url: string; model: string };
const cands: Cand[] = [];
const providers = KEY_PROVIDERS.filter((p) =>
(!names || names.includes(p.name)) && cleanKey(Deno.env.get(p.env)));
const depth = Math.max(0, ...providers.map((p) => p.models.length));
for (let i = 0; i < depth; i++) {
for (const p of providers) {
const model = p.models[i];
if (!model) continue;
if (only && only !== `${p.name}/${model}`) continue;
cands.push({ name: p.name, key: cleanKey(Deno.env.get(p.env)), url: p.url, model });
}
}
if (!cands.length) return null;
const start = only ? 0 : (keyRotate++) % cands.length;
const ordered = [...cands.slice(start), ...cands.slice(0, start)];
const now = Date.now();
for (const c of ordered) {
const id = `${c.name}/${c.model}`;
if (!only && now - (failedAt.get(id) ?? 0) < 600_000) continue;
try {
const ctl = new AbortController();
const timer = setTimeout(() => ctl.abort(), c.name === "modelscope" ? 60_000 : 20_000);
const want = Number(body.max_tokens ?? 2048) || 2048;
const res = await fetch(c.url, {
method: "POST",
headers: { authorization: `Bearer ${c.key}`, "content-type": "application/json" },
body: JSON.stringify({
model: c.model, messages, stream: false,
// Groq 免费层每分钟 token 上限低，输出上限压到 1024 防限流
max_tokens: Math.min(want, c.name === "groq" ? 1024 : 2048),
...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
// 魔搭 Qwen/GLM/DeepSeek 混合思考模型默认开思考，小 max_tokens 会只出思考不出正文甚至上游 400；
// 官方 OpenAI 兼容接口支持 enable_thinking 关闭思考，只对魔搭发送、其余渠道不加此字段。
...(c.name === "modelscope" ? { enable_thinking: false } : {}),
}),
signal: ctl.signal,
});
clearTimeout(timer);
if (!res.ok) {
// 保留上游错误原因（截断脱敏）便于定位 400/403，不回显密钥
const errText = (await res.text().catch(() => "")).replace(/Bearer\s+\S+/gi, "Bearer ***").slice(0, 220);
throw new Error(`${id} ${res.status} ${errText}`.trim());
}
const data = await res.json();
const msg = data?.choices?.[0]?.message;
// 推理型（如硅基流动 DeepSeek-R1 蒸馏）正文可能在 reasoning_content
const content = (typeof msg?.content === "string" && msg.content.trim())
? msg.content : msg?.reasoning_content;
if (typeof content !== "string" || !content.trim()) throw new Error(`${id} empty`);
return { content, model: id, usage: data.usage ?? null };
} catch (e) {
failedAt.set(id, Date.now());
attempts.push(String((e as Error).message ?? e));
}
}
return null;
}
const keyProviderOf = (wanted: string) =>
KEY_PROVIDERS.find((p) => wanted.startsWith(p.name + "/"));

// 免费池调用：智谱/Groq 官方免费先行，魔搭/NVIDIA/硅基流动免费随后轮换，再匿名真免费，
// 再试 AIHubMix 免费模型逐个切换（失败冷却 10 分钟），最后其余匿名兜底，永不付费。
async function callFree(
apiKey: string,
messages: Msg[],
body: Record<string, unknown>,
attempts: string[],
onlyModel?: string,
) {
if (onlyModel && keyProviderOf(onlyModel)) {
return await callKeyProviders(messages, body, attempts, undefined, onlyModel);
}
if (!onlyModel) {
const keyed = await callKeyProviders(messages, body, attempts, ["zhipu", "groq"]);
if (keyed) return keyed;
const silicon = await callKeyProviders(messages, body, attempts, ["modelscope", "nvidia", "siliconflow"]);
if (silicon) return silicon;
const primary = await callAnonFree(messages, attempts, 0, 4);
if (primary) return primary;
}
let models = apiKey ? await getModels(apiKey) : [];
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
if (!onlyModel) {
const gemini = await callKeyProviders(messages, body, attempts, ["gemini"]);
if (gemini) return gemini;
return await callAnonFree(messages, attempts, 4);
}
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

// 任一渠道密钥已配置即可运行；全部未配置时匿名免费兜底仍可用
const apiKey = cleanKey(Deno.env.get("AIHUBMIX_API_KEY"));

if (path === "/v1/models" && req.method === "GET") {
const models = apiKey ? await getModels(apiKey) : [];
const keyModels = KEY_PROVIDERS
.filter((p) => cleanKey(Deno.env.get(p.env)))
.flatMap((p) => p.models.map((m) => ({
id: `${p.name}/${m}`, object: "model", owned_by: p.name,
})));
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
...keyModels,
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
// 指定具体模型：只允许免费白名单，付费直接拒绝。
const kp = keyProviderOf(wanted);
if (kp) {
if (!kp.models.includes(wanted.slice(kp.name.length + 1))) {
return json({ error: { message: `只允许免费模型，付费模型已拒绝: ${wanted}`}}, 400);
}
got = await callFree(apiKey, messages, body, attempts, wanted);
} else {
const upstream = wanted.replace(/^aihubmix\//, "");
if (!isFree(upstream)) {
return json({ error: { message: `只允许免费模型，付费模型已拒绝: ${wanted}`}}, 400);
}
got = await callFree(apiKey, messages, body, attempts, upstream);
}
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
