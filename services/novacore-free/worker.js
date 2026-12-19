// 星核免费模型代理（NovaCore Free）
// 路由：szxfuyin.com/novacore-free/*  → 本 Worker（或并入 xinyang-browser Worker）
// OpenAI 兼容：GET /novacore-free/v1/models，POST /novacore-free/v1/chat/completions
// 密钥只放 Cloudflare Worker Secret，绝不进 APK/公开仓库：
//   AIHUBMIX_API_KEY（免费 -free 路由）、OPENROUTER_API_KEY（零价 :free，key 限额 USD 0）
//   可选 NOVACORE_FREE_TOKEN：设置后请求须带 Authorization: Bearer <token>
// 无密钥时走 Pollinations 匿名免费通道（限流严，作兜底）。
// 模型列表实时拉取（缓存1小时）= 每日自动更新最新免费模型；免费优先、限流自动切换、永不付费：
// 只调用 -free / :free / 零价模型，付费模型一律拒绝。

const AGENTS = {
  "novacore-free": { name: "星核 NovaCore 免费自动", sys: "你是星核 NovaCore 智能助手，用中文简洁准确回答。" },
  "muse-free": { name: "Muse 渠道（免费池）", sys: "你是 Muse 渠道的智能助手（经星核免费模型池回答），用中文简洁准确回答。" },
  "hermes-free": { name: "Hermes 爱马仕（免费池）", sys: "你是 Hermes 爱马仕智能体渠道（经星核免费模型池回答），擅长任务执行与工具规划，用中文回答。" },
  "openclaw-free": { name: "OpenClaw 小龙虾（免费池）", sys: "你是 OpenClaw 小龙虾智能体渠道（经星核免费模型池回答），擅长自动化与多步任务，用中文回答。" },
  "chief-queued": { name: "Chief（排队中，未配通）", sys: null },
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS" },
  });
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
  const r = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "openai", messages }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error("pollinations " + r.status);
  const d = JSON.parse(text);
  const content = d.choices?.[0]?.message?.content;
  if (!content) throw new Error("pollinations empty");
  return { content, model: "pollinations/openai-fast", usage: d.usage || null };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/novacore-free/, "");
    if (request.method === "OPTIONS") return json({});
    if (env.NOVACORE_FREE_TOKEN) {
      const auth = request.headers.get("authorization") || "";
      if (auth !== "Bearer " + env.NOVACORE_FREE_TOKEN) return json({ error: { message: "unauthorized" } }, 401);
    }
    if (path === "/v1/models" && request.method === "GET") {
      const cat = await freeCatalog();
      const agents = Object.entries(AGENTS).map(([id, a]) => ({ id, object: "model", owned_by: "novacore", name: a.name }));
      return json({ object: "list", data: [...agents, ...cat.map((c) => ({ id: c.id, object: "model", owned_by: c.provider, created: c.created }))] });
    }
    if (path === "/v1/chat/completions" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch (e) { return json({ error: { message: "bad json" } }, 400); }
      const wanted = body.model || "novacore-free";
      if (wanted === "chief-queued") {
        return json({ id: "chatcmpl-chief", object: "chat.completion", model: wanted, choices: [{ index: 0, message: { role: "assistant", content: "Chief 尚未配通，消息已排队。配通后会真实回复，这里不伪造 Chief 本人回答。" }, finish_reason: "stop" }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } });
      }
      const agent = AGENTS[wanted];
      let messages = Array.isArray(body.messages) ? body.messages : [];
      if (agent?.sys) messages = [{ role: "system", content: agent.sys }, ...messages];
      // 指定具体免费模型时只试它；智能体/自动时按最新免费优先逐个切换
      let cands = await freeCatalog();
      if (!agent) {
        cands = cands.filter((c) => c.id === wanted || c.upstream === wanted);
        if (!cands.length) return json({ error: { message: "只允许免费模型，付费模型已拒绝: " + wanted } }, 400);
      }
      const attempts = [];
      for (const cand of cands.slice(0, 12)) {
        try {
          const got = await callUpstream(env, cand, messages, body);
          if (!got) continue;
          return json({ id: "chatcmpl-novacore", object: "chat.completion", model: got.model, choices: [{ index: 0, message: { role: "assistant", content: got.content }, finish_reason: "stop" }], usage: got.usage, novacore: { agent: wanted, attempts } });
        } catch (e) { attempts.push(String(e.message || e)); }
      }
      try {
        const got = await callPollinations(messages);
        return json({ id: "chatcmpl-novacore", object: "chat.completion", model: got.model, choices: [{ index: 0, message: { role: "assistant", content: got.content }, finish_reason: "stop" }], usage: got.usage, novacore: { agent: wanted, attempts } });
      } catch (e) { attempts.push(String(e.message || e)); }
      return json({ error: { message: "免费模型暂时全部限流或未配置后端密钥，请稍后重试；永不自动转付费。", attempts } }, 429);
    }
    return json({ error: { message: "not found" } }, 404);
  },
};
