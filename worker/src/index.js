// Cloudflare Worker for the Stretch–Stakes Assessment.
// Static assets (./app) are served by Workers Static Assets; this script only handles /api/*.
import Anthropic from "@anthropic-ai/sdk";
import KB from "../../docs/knowledge_base.md";
import { TEARDOWN, PROBE, CHAT } from "./prompts.js";

const MAX_BODY = 60_000; // bytes
const MAX_CHAT_TURNS = 10;

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

function systemBlocks(taskPrompt) {
  // Task prompt + knowledge base, cached as one stable prefix.
  return [
    {
      type: "text",
      text: `${taskPrompt}\n\n<knowledge_base>\n${KB}\n</knowledge_base>`,
      cache_control: { type: "ephemeral" },
    },
  ];
}

function participantBlock(summary) {
  return `<participant_data>\n${JSON.stringify(summary)}\n</participant_data>`;
}

async function readJson(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) throw new HttpError(413, "Request too large.");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, "Request too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function checkOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return; // same-origin navigations and non-browser tools; rate limiting still applies
  const host = new URL(request.url).host;
  const o = new URL(origin);
  if (o.host !== host && o.hostname !== "localhost" && o.hostname !== "127.0.0.1") {
    throw new HttpError(403, "Cross-origin requests are not allowed.");
  }
}

async function checkRate(request, env, cost = 1) {
  if (!env.AI_LIMIT) return;
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  for (let i = 0; i < cost; i++) {
    const { success } = await env.AI_LIMIT.limit({ key: ip });
    if (!success) throw new HttpError(429, "Too many requests. Please wait a minute and try again.");
  }
}

function client(env) {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, "AI analysis is not configured.");
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2 });
}

const model = (env) => env.MODEL || "claude-opus-5-5";

// Stream Claude's text deltas to the browser as plain UTF-8 text.
function streamText(env, ctx, params) {
  const anthropic = client(env);
  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  const run = (async () => {
    try {
      const stream = anthropic.beta.messages.stream({
        model: model(env),
        thinking: { type: "adaptive" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        ...params,
      });
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          await writer.write(enc.encode(event.delta.text));
        }
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal") {
        await writer.write(enc.encode("\n\n_The analysis could not be completed for this request._"));
      } else if (final.stop_reason === "max_tokens") {
        await writer.write(enc.encode("\n\n_(The analysis was cut short. Ask a follow-up question for the rest.)_"));
      }
    } catch (err) {
      const msg =
        err instanceof Anthropic.RateLimitError
          ? "The AI service is busy. Please try again in a minute."
          : err instanceof Anthropic.AuthenticationError
            ? "The AI service is not configured correctly."
            : err instanceof Anthropic.APIError
              ? `The AI service returned an error (${err.status}).`
              : "The connection to the AI service failed.";
      console.error("stream error", err?.status, err?.message);
      try {
        await writer.write(enc.encode(`\n\n[[SSA_ERROR]] ${msg}`));
      } catch {}
    } finally {
      try {
        await writer.close();
      } catch {}
    }
  })();
  ctx.waitUntil(run);

  return new Response(readable, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function teardown(request, env, ctx) {
  const body = await readJson(request);
  if (!body || typeof body.summary !== "object") throw new HttpError(400, "Missing summary.");
  await checkRate(request, env, 2);
  return streamText(env, ctx, {
    max_tokens: 24000,
    output_config: { effort: "medium" },
    system: systemBlocks(TEARDOWN),
    messages: [
      {
        role: "user",
        content: `${participantBlock(body.summary)}\n\nWrite my teardown.`,
      },
    ],
  });
}

async function chat(request, env, ctx) {
  const body = await readJson(request);
  if (!body || typeof body.summary !== "object" || !Array.isArray(body.messages))
    throw new HttpError(400, "Missing summary or messages.");
  const history = body.messages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!history.length || history[history.length - 1].role !== "user") throw new HttpError(400, "Last message must be from the user.");
  if (history.filter((m) => m.role === "user").length > MAX_CHAT_TURNS)
    throw new HttpError(429, "Chat limit reached for this session.");
  await checkRate(request, env, 1);
  const teardownText = typeof body.teardown === "string" ? body.teardown.slice(0, 20000) : "";
  return streamText(env, ctx, {
    max_tokens: 8000,
    output_config: { effort: "low" },
    system: systemBlocks(CHAT),
    messages: [
      {
        role: "user",
        content: `${participantBlock(body.summary)}\n\n<teardown_already_given>\n${teardownText}\n</teardown_already_given>\n\nI will now ask follow-up questions.`,
      },
      { role: "assistant", content: "Understood. Ask me anything about your results." },
      ...history,
    ],
  });
}

async function probe(request, env) {
  const body = await readJson(request);
  const pick = (k, n) => (typeof body?.[k] === "string" ? body[k].slice(0, n) : "");
  const data = {
    goal: pick("goal", 300),
    horizon: pick("horizon", 20),
    bps: pick("bps", 4000),
    obstacle: pick("obstacle", 600),
    plan: pick("plan", 600),
  };
  if (!data.goal && !data.bps) throw new HttpError(400, "Missing goal.");
  await checkRate(request, env, 1);
  const anthropic = client(env);
  const res = await anthropic.beta.messages.create({
    model: model(env),
    max_tokens: 4000,
    thinking: { type: "adaptive" },
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { questions: { type: "array", items: { type: "string" } } },
          required: ["questions"],
          additionalProperties: false,
        },
      },
    },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: systemBlocks(PROBE),
    messages: [{ role: "user", content: `${participantBlock(data)}\n\nAsk me your two questions.` }],
  });
  if (res.stop_reason === "refusal") throw new HttpError(502, "No questions available.");
  const text = res.content.find((b) => b.type === "text")?.text || "{}";
  let questions = [];
  try {
    questions = JSON.parse(text).questions || [];
  } catch {}
  questions = questions.filter((q) => typeof q === "string" && q.trim()).slice(0, 2);
  if (questions.length < 2) throw new HttpError(502, "No questions available.");
  return json({ questions });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        return json({ ok: true, ai: Boolean(env.ANTHROPIC_API_KEY), model: model(env) });
      }
      if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
      checkOrigin(request);
      if (url.pathname === "/api/teardown") return await teardown(request, env, ctx);
      if (url.pathname === "/api/chat") return await chat(request, env, ctx);
      if (url.pathname === "/api/probe") return await probe(request, env);
      throw new HttpError(404, "Not found.");
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      if (err instanceof Anthropic.RateLimitError) return json({ error: "The AI service is busy. Try again shortly." }, 503);
      if (err instanceof Anthropic.APIError) {
        console.error("api error", err.status, err.message);
        return json({ error: "The AI service returned an error." }, 502);
      }
      console.error("unhandled", err?.message);
      return json({ error: "Something went wrong." }, 500);
    }
  },
};
