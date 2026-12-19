// 星核免费模型代理（NovaCore Free） NOVACORE_FREE_FULL_2026_12_20_9
// 路由：szxfuyin.com/novacore-free/*  → 本 Worker（或并入 xinyang-browser Worker）
// OpenAI 兼容：GET /novacore-free/v1/models，POST /novacore-free/v1/chat/completions
// 全部密钥只放 Supabase Secret（AIHUBMIX/ZHIPU/GEMINI/GROQ_API_KEY），
// 绝不进 APK/公开仓库/Cloudflare。本 Worker 只转发 Supabase Edge
// Function novacore-free（anon key 是公开的）；转发失败才走本地兜底。
// Cloudflare Workers AI 绑定 env.AI（免费 10000 Neurons/天，超额在免费计划直接失败不扣费）：
// 指定 cloudflare/@cf/... 模型走 env.AI.run；自动链里只作 Supabase 转发失败后的兜底，不抢智谱优先。
// 可选 NOVACORE_FREE_TOKEN：本地兜底时请求须带 Authorization: Bearer <token>
// 模型列表实时拉取（缓存1小时）= 每日自动更新最新免费模型；免费优先、限流自动切换、永不付费：
// 只调用 -free / :free / 零价模型，付费模型一律拒绝。

const AGENTS = {
  "novacore-free": { name: "星核 NovaCore 免费自动", sys: "你是星核 NovaCore 智能助手，用中文简洁准确回答。" },
  "muse-free": { name: "Muse 渠道（免费池）", sys: "你是 Muse 渠道的智能助手（经星核免费模型池回答），用中文简洁准确回答。" },
  "hermes-free": { name: "Hermes 爱马仕（免费池）", sys: "你是 Hermes 爱马仕智能体渠道（经星核免费模型池回答），擅长任务执行与工具规划，用中文回答。" },
  "openclaw-free": { name: "OpenClaw 小龙虾（免费池）", sys: "你是 OpenClaw 小龙虾智能体渠道（经星核免费模型池回答），擅长自动化与多步任务，用中文回答。" },
  "chief-free": { name: "NovaCore Chief 星核总管（免费池）", sys: "你是 NovaCore Chief 星核总管，是星核自己的总管智能体，不是原版 DSH Chief。你负责把任务分派给 Muse、星核 NovaCore、Hermes 爱马仕、OpenClaw 小龙虾四个渠道，汇总各渠道结果后用中文给出清晰结论、完成情况和下一步。不要冒充任何原版软件或真人。" },
  "chief-queued": { name: "原版 DSH Chief（未配对）", sys: null },
};

// Supabase 免填密钥转发：项目 URL + 公开 anon key（已公开在粉丝站页面）
const SUPABASE_FN = "https://ayriahgjhqxtmberyxxu.supabase.co/functions/v1/novacore-free";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5cmlhaGdqaHF4dG1iZXJ5eHh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MjEyMDIsImV4cCI6MjExMjE5NzIwMn0.eK-zRn4_LndG-IGlEpgmdwr8gGat-G71CSDypifTa5w";

async function forwardSupabase(request, path, presetBody) {
  const init = { method: request.method, headers: { "content-type": "application/json", apikey: SUPABASE_ANON_KEY, authorization: "Bearer " + SUPABASE_ANON_KEY } };
  if (request.method === "POST") init.body = presetBody ?? await request.text();
  const r = await fetch(SUPABASE_FN + path, init);
  // 透传上游 body 与 content-type：stream:true 时是 SSE(text/event-stream)，不能改成 JSON
  const fh = { "content-type": r.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-cache", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "x-novacore-free-build": "2026-12-20.9" };
  for (const h of ["x-novacore-free-modelscope", "x-novacore-free-upstream"]) { const v = r.headers.get(h); if (v) fh[h] = v; }
  return new Response(r.body, { status: r.status, headers: fh });
}

function json(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "x-novacore-free-build": "2026-12-20.9", ...extraHeaders },
  });
}

// stream:true 时按 OpenAI SSE 格式分块输出（手机软件按流式解析，普通 JSON 会请求失败重试）
// 上游仍是非流式拿到完整回复，这里拆成小块逐段发：role 首块 → content 分块 → finish_reason → [DONE]
function sse(content, model, id = "chatcmpl-novacore") {
  const enc = new TextEncoder();
  const chunk = (delta, finish = null) => "data: " + JSON.stringify({ id, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, delta, finish_reason: finish }] }) + "\n\n";
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(chunk({ role: "assistant", content: "" })));
      const text = String(content || "");
      for (let i = 0; i < text.length; i += 24) controller.enqueue(enc.encode(chunk({ content: text.slice(i, i + 24) })));
      controller.enqueue(enc.encode(chunk({}, "stop")));
      controller.enqueue(enc.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "x-novacore-free-build": "2026-12-20.9" } });
}
// 按请求 stream 标志选输出格式
function reply(body, content, model, extra = {}) {
  if (body.stream) return sse(content, model, extra.id);
  return json({ id: extra.id || "chatcmpl-novacore", object: "chat.completion", model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: extra.usage ?? null, ...(extra.novacore ? { novacore: extra.novacore } : {}) });
}

async function fetchJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, cf: { cacheTtl: 3600 } });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

// 实时免费模型清单：AIHubMix -free + OpenRouter 零价，最新优先
async function freeCatalog() {
  const out = [];
  try {
    const d = await fetchJson("https://aihubmix.com/v1/models");
    for (const m of d.data || []) if (/-free$|:free$/.test(m.id)) out.push({ id: "aihubmix/" + m.id, upstream: m.id, provider: "aihubmix", created: m.created || 0 });
  } catch (e) {}
  try {
    const d = await fetchJson("https://openrouter.ai/api/v1/models");
    for (const m of d.data || []) {
      const p = m.pricing || {};
      const zero = ["prompt", "completion", "request"].every((k) => !p[k] || Number(p[k]) === 0);
      if (zero || /:free$/.test(m.id) || m.id === "openrouter/free") out.push({ id: "openrouter/" + m.id, upstream: m.id, provider: "openrouter", created: m.created || 0 });
    }
  } catch (e) {}
  out.sort((a, b) => b.created - a.created);
  return out;
}

async function callUpstream(env, cand, messages, body) {
  const isOR = cand.provider === "openrouter";
  const key = isOR ? env.OPENROUTER_API_KEY : env.AIHUBMIX_API_KEY;
  if (!key) return null; // 未配置密钥跳过
  const url = isOR ? "https://openrouter.ai/api/v1/chat/completions" : "https://aihubmix.com/v1/chat/completions";
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify({ model: cand.upstream, messages, stream: false, max_tokens: body.max_tokens || 2048, temperature: body.temperature }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(cand.id + " " + r.status);
  const d = JSON.parse(text);
  const content = d.choices?.[0]?.message?.content;
  if (!content) throw new Error(cand.id + " empty");
  return { content, model: cand.id, usage: d.usage || null };
}

async function callPollinations(messages) {
  // GET 文本接口（POST /openai 已 402/503；GET hello 实测可回复，上游别名故障时如实报错）
  const sys = messages.find((m) => m.role === "system")?.content || "";
  const hist = messages.filter((m) => m.role !== "system").slice(-6)
    .map((m) => (m.role === "assistant" ? "助手：" : "用户：") + String(m.content)).join("\n");
  const prompt = (sys ? sys + "\n" : "") + hist + "\n助手：";
  const r = await fetch("https://text.pollinations.ai/" + encodeURIComponent(prompt.slice(0, 3000)) + "?model=openai-fast");
  const text = await r.text();
  if (!r.ok) throw new Error("pollinations-get " + r.status);
  const content = text.trim();
  if (!content || content.startsWith("{")) throw new Error("pollinations-get empty");
  return { content, model: "pollinations/openai-fast", usage: null };
}

// Cloudflare Workers AI 免费渠道（绑定 env.AI，2026-12-20 接入）：
// 每日 10000 Neurons 免费额度，Workers 免费计划超额直接失败、永不自动转付费。
// 白名单只含目录内文本模型；env.AI 未绑定时自动跳过不报错。
// 2026-12-20 实测修复：qwen3-30b-a3b-fp8 已于 2026-11-20 弃用（410/5028），
// glm-4.7-flash 返回空正文；换官方推荐替代 gemma-4-26b-a4b-it / qwen3.8-27b，
// 保留已实测通的 llama-3.1-8b-instruct-fp8-fast。
const CF_MODELS = [
  "@cf/meta/llama-3.1-8b-instruct-fp8-fast",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/qwen/qwen3.8-27b",
];
function cfExtract(r) {
  const msg = r?.choices?.[0]?.message || r?.result?.choices?.[0]?.message || {};
  return r?.response || r?.result?.response || msg.content ||
    msg.reasoning_content || msg.reasoning ||
    r?.reasoning_content || r?.result?.reasoning_content ||
    r?.output_text || r?.result?.output_text || "";
}
async function callCloudflare(env, messages, body, attempts, onlyModel) {
  if (!env.AI || typeof env.AI.run !== "function") return null; // 未绑定自动跳过
  const models = onlyModel ? [onlyModel] : CF_MODELS;
  for (const model of models) {
    // 推理模型先关/降思考，避免 max_tokens 全耗在 reasoning 上正文为空；
    // 空正文再以更大 max_tokens 重试一次。
    const extra = model.includes("gemma-4")
      ? { chat_template_kwargs: { enable_thinking: false } }
      : model.includes("qwen3.8") ? { reasoning_effort: "low" } : {};
    const tries = [Math.min(Math.max(Number(body.max_tokens) || 1024, 1024), 2048), 4096];
    for (let t = 0; t < tries.length; t++) {
      try {
        const run = env.AI.run(model, {
          messages,
          max_tokens: tries[t],
          temperature: body.temperature,
          ...extra,
        });
        const r = await Promise.race([
          run,
          new Promise((_, reject) => setTimeout(() => reject(new Error("cloudflare timeout")), 30000)),
        ]);
        const content = cfExtract(r);
        if (!String(content).trim()) {
          if (t === 0) { attempts.push("cloudflare/" + model + " empty, retry larger"); continue; }
          throw new Error("cloudflare/" + model + " empty");
        }
        return { content: String(content), model: "cloudflare/" + model, usage: r?.usage || r?.result?.usage || null };
      } catch (e) { attempts.push(String(e.message || e)); break; }
    }
  }
  return null;
}

// 匿名真免费兜底链（2026-12-19 实测通，永不付费/不绑卡）：
// Kilo Gateway 免费模型匿名 200次/小时/IP（提示可能被上游记录，勿发敏感内容）；
// Free.ai 自托管模型匿名每日免费池；BlockRun 免费模型无钱包无密钥；
// OVHcloud 匿名层 2次/分钟/模型；LLM7 匿名额度；Pollinations GET 最后。
const ANON_FREE = [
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
async function callAnonFree(messages, attempts, offset = 0, limit = ANON_FREE.length) {
  for (const [name, url, model] of ANON_FREE.slice(offset, offset + limit)) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages, max_tokens: 1024 }), signal: ctl.signal });
      clearTimeout(timer);
      const d = await r.json().catch(() => ({}));
      const content = d.choices?.[0]?.message?.content;
      if (!r.ok || !content) throw new Error(name + "/" + model + " " + r.status);
      return { content, model: name + "/" + model, usage: d.usage || null };
    } catch (e) { attempts.push(String(e.message || e)); }
  }
  if (offset + limit >= ANON_FREE.length) {
    try { return await callPollinations(messages); } catch (e) { attempts.push(String(e.message || e)); }
  }
  return null;
}


// 免费池调用：最新免费优先逐个切换，永不付费；全失败返回 null 并记录 attempts
async function callFree(env, messages, body, attempts) {
  // 匿名真免费在前（AIHubMix/OpenRouter 免费额度限流时仍能用），再试密钥免费池，最后其余匿名兜底
  const primary = await callAnonFree(messages, attempts, 0, 4);
  if (primary) return primary;
  const cf = await callCloudflare(env, messages, body, attempts);
  if (cf) return cf;
  const cands = await freeCatalog();
  for (const cand of cands.slice(0, 12)) {
    try {
      const got = await callUpstream(env, cand, messages, body);
      if (got) return got;
    } catch (e) { attempts.push(String(e.message || e)); }
  }
  return await callAnonFree(messages, attempts, 4);
}

// NovaCore Chief 星核总管：真实分派四个渠道（同一免费池不同角色），再汇总
async function callChief(env, messages, body, attempts) {
  const task = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const roles = [["muse-free", "Muse"], ["novacore-free", "星核 NovaCore"], ["hermes-free", "Hermes 爱马仕"], ["openclaw-free", "OpenClaw 小龙虾"]];
  const settled = await Promise.allSettled(roles.map(async ([id, label]) => {
    const got = await callFree(env, [{ role: "system", content: AGENTS[id].sys + " 你是被 NovaCore Chief 分派的子渠道，只完成你负责的部分，简洁汇报。" }, { role: "user", content: String(task) }], { ...body, max_tokens: 800 }, attempts);
    if (!got) throw new Error(label + " 免费池暂不可用");
    return { label, model: got.model, content: got.content };
  }));
  const done = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!done.length) return null;
  const brief = done.map((d) => "【" + d.label + "】" + d.content).join("\n\n");
  const summary = await callFree(env, [{ role: "system", content: AGENTS["chief-free"].sys }, { role: "user", content: "任务：" + task + "\n\n各渠道汇报：\n" + brief + "\n\n请汇总成最终答复，标明哪些渠道完成了、结论是什么、下一步做什么。" }], body, attempts);
  const content = summary ? summary.content : brief;
  return { content, model: summary?.model || done[0].model, usage: summary?.usage || null, dispatch: done.map((d) => ({ channel: d.label, model: d.model })) };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/novacore-free(\/chief)?/, "");
    if (request.method === "OPTIONS") return json({});
    // 密钥只在 Supabase：/v1/ 先转发 Supabase 函数（智谱优先），失败才本地兜底；
    // 指定 cloudflare/... 模型直接走 env.AI；模型列表把 Cloudflare 条目并入 Supabase 列表。
    let presetBody = null;
    let presetParsed = null;
    if (path === "/v1/models" && request.method === "GET" && env.AI) {
      try {
        const r = await forwardSupabase(request, path);
        if (r.ok) {
          const d = await r.clone().json().catch(() => null);
          if (d && Array.isArray(d.data)) {
            const have = new Set(d.data.map((m) => m.id));
            for (const m of CF_MODELS) {
              const id = "cloudflare/" + m;
              if (!have.has(id)) d.data.push({ id, object: "model", owned_by: "cloudflare" });
            }
            const degraded = !d.data.some((m) => /^(zhipu|groq|siliconflow|nvidia|modelscope|gemini)\//.test(m.id || ""));
            return json(d, 200, degraded ? { "x-novacore-free-upstream": "supabase-degraded-agents-only" } : { "x-novacore-free-upstream": "supabase-full" });
          }
        }
        return r;
      } catch (e) { /* 转发失败再走本地兜底 */ }
    } else if (path === "/v1/chat/completions" && request.method === "POST") {
      presetBody = await request.text();
      try { presetParsed = JSON.parse(presetBody); } catch (e) { presetParsed = null; }
      const wanted0 = presetParsed?.model || "novacore-free";
      if (typeof wanted0 === "string" && wanted0.startsWith("cloudflare/")) {
        const upstream = wanted0.slice("cloudflare/".length);
        if (!CF_MODELS.includes(upstream)) return json({ error: { message: "只允许免费模型，付费模型已拒绝: " + wanted0 } }, 400);
        const attempts = [];
        const got = await callCloudflare(env, Array.isArray(presetParsed.messages) ? presetParsed.messages : [], presetParsed, attempts, upstream);
        if (!got) return json({ error: { message: "Cloudflare Workers AI 暂时不可用或未绑定，请稍后重试；永不自动转付费。", attempts } }, 429);
        return reply(presetParsed, got.content, got.model, { usage: got.usage, novacore: { agent: wanted0, attempts } });
      }
      try {
        const r = await forwardSupabase(request, path, presetBody);
        if (r.ok) return r;
        // 指定具体模型（智谱/Groq/硅基流动/Gemini 白名单等）以 Supabase 结果为准：
        // 白名单模型上游失败（如硅基流动 401）须如实透传 429+attempts，
        // 不能落本地目录兜底被误报“付费模型已拒绝”；名单外付费模型 Supabase 已 400 拒绝。
        if (!AGENTS[wanted0]) {
          // Supabase 线上若是只含六渠道的简化版，会对白名单指定模型报 unknown_model；
          // 这是部署版本不对，不是模型不存在，如实报 429 部署异常，绝不落本地目录误报。
          if (/^(zhipu|groq|siliconflow|nvidia|modelscope|gemini)\//.test(wanted0)) {
            const peek = await r.clone().text().catch(() => "");
            if (peek.includes("unknown_model")) return json({ error: { message: "后端 Supabase 函数不是完整版（只含六渠道），指定免费模型暂时不可用，请重新部署完整版 supabase-function.ts；永不自动转付费: " + wanted0, attempts: ["supabase-degraded unknown_model"] } }, 429, { "x-novacore-free-upstream": "supabase-degraded-agents-only" });
          }
          return r;
        }
        // Supabase 转发失败（限流等）：智能体/自动模型先试 Cloudflare 兜底，再走本地链
        const agent0 = AGENTS[wanted0];
        if (agent0?.sys && wanted0 !== "chief-free") {
          const attempts = [];
          const msgs = [{ role: "system", content: agent0.sys }, ...(Array.isArray(presetParsed?.messages) ? presetParsed.messages : [])];
          const got = await callCloudflare(env, msgs, presetParsed || {}, attempts);
          if (got) return reply(presetParsed || {}, got.content, got.model, { usage: got.usage, novacore: { agent: wanted0, attempts } });
        }
        if (wanted0 === "chief-queued") return r;
        // 其余情况落到本地兜底链（chief 本地分派/匿名免费等）
      } catch (e) { /* 转发失败再走本地兜底 */ }
    } else if (path.startsWith("/v1/")) {
      try { return await forwardSupabase(request, path); } catch (e) { /* 转发失败再走本地兜底 */ }
    }
    if (env.NOVACORE_FREE_TOKEN) {
      const auth = request.headers.get("authorization") || "";
      if (auth !== "Bearer " + env.NOVACORE_FREE_TOKEN) return json({ error: { message: "unauthorized" } }, 401);
    }
    if (path === "/v1/models" && request.method === "GET") {
      const cat = await freeCatalog();
      const agents = Object.entries(AGENTS).map(([id, a]) => ({ id, object: "model", owned_by: "novacore", name: a.name }));
      const cfModels = env.AI ? CF_MODELS.map((m) => ({ id: "cloudflare/" + m, object: "model", owned_by: "cloudflare" })) : [];
      return json({ object: "list", data: [...agents, ...cfModels, ...cat.map((c) => ({ id: c.id, object: "model", owned_by: c.provider, created: c.created }))] });
    }
    if (path === "/v1/chat/completions" && request.method === "POST") {
      let body = presetParsed;
      if (!body) { try { body = await request.json(); } catch (e) { return json({ error: { message: "bad json" } }, 400); } }
      const wanted = body.model || "novacore-free";
      if (wanted === "chief-queued") {
        return reply(body, "原版 DSH Chief 尚未配对，消息已排队。星核自己的 NovaCore Chief 星核总管请选择 chief-free 渠道，这里不冒充原版 Chief 回答。", wanted, { id: "chatcmpl-chief", usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } });
      }
      if (wanted === "chief-free" || wanted === "novacore-chief") {
        const attempts = [];
        const got = await callChief(env, Array.isArray(body.messages) ? body.messages : [], body, attempts);
        if (!got) return json({ error: { message: "NovaCore Chief 免费模型暂时全部限流或未配置后端密钥，请稍后重试；永不自动转付费。", attempts } }, 429);
        return reply(body, got.content, got.model, { id: "chatcmpl-novacore-chief", usage: got.usage, novacore: { agent: "chief-free", dispatch: got.dispatch, attempts } });
      }
      const agent = AGENTS[wanted];
      let messages = Array.isArray(body.messages) ? body.messages : [];
      if (agent?.sys) messages = [{ role: "system", content: agent.sys }, ...messages];
      // 指定具体免费模型时只试它；智能体/自动时按最新免费优先逐个切换
      let cands = await freeCatalog();
      if (!agent) {
        cands = cands.filter((c) => c.id === wanted || c.upstream === wanted);
        if (!cands.length) {
          // 智谱/Groq/硅基流动/Gemini 指定模型走 Supabase 白名单，本地目录没有条目；
          // 转发异常落到这里时如实报暂时不可用，绝不误报“付费模型已拒绝”，也绝不调用付费模型。
          if (/^(zhipu|groq|siliconflow|nvidia|modelscope|gemini)\//.test(wanted)) return json({ error: { message: "指定模型暂时不可用或不在免费白名单，请稍后重试；永不自动转付费: " + wanted } }, 429);
          return json({ error: { message: "只允许免费模型，付费模型已拒绝: " + wanted } }, 400);
        }
      }
      const attempts = [];
      for (const cand of cands.slice(0, 12)) {
        try {
          const got = await callUpstream(env, cand, messages, body);
          if (!got) continue;
          return reply(body, got.content, got.model, { usage: got.usage, novacore: { agent: wanted, attempts } });
        } catch (e) { attempts.push(String(e.message || e)); }
      }
      if (agent) {
        const got = await callCloudflare(env, messages, body, attempts);
        if (got) return reply(body, got.content, got.model, { usage: got.usage, novacore: { agent: wanted, attempts } });
      }
      try {
        const got = await callAnonFree(messages, attempts);
        if (!got) throw new Error("anon-free all limited");
        return reply(body, got.content, got.model, { usage: got.usage, novacore: { agent: wanted, attempts } });
      } catch (e) { attempts.push(String(e.message || e)); }
      return json({ error: { message: "免费模型暂时全部限流或未配置后端密钥，请稍后重试；永不自动转付费。", attempts } }, 429);
    }
    return json({ error: { message: "not found" } }, 404);
  },
};
