// Netlify Function: POST /api/chat
// Receives the chat history from the browser, adds the portfolio system prompt,
// calls Groq (free tier) and streams the reply back as plain text.

import { SYSTEM_PROMPT } from "../../server/portfolioContext.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

const MAX_MESSAGES = 10; // only the most recent turns are sent
const MAX_CHARS = 1000; // per message
const RATE_LIMIT = 15; // requests per IP...
const RATE_WINDOW_MS = 60_000; // ...per minute

// Best-effort, per-instance rate limit (resets when the function cold-starts).
const hits = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT;
}

function errorResponse(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sanitizeMessages(input) {
  if (!Array.isArray(input)) return null;
  const cleaned = input
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim()
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  // Conversation must start with a user turn.
  while (cleaned.length && cleaned[0].role !== "user") cleaned.shift();
  return cleaned.length ? cleaned : null;
}

export default async function handler(req, context) {
  if (req.method !== "POST") return errorResponse(405, "Method not allowed");

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return errorResponse(500, "Chat is not configured (missing GROQ_API_KEY).");

  const ip =
    context?.ip || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (isRateLimited(ip)) {
    return errorResponse(429, "Too many messages — please wait a minute and try again.");
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "Invalid JSON body.");
  }
  const messages = sanitizeMessages(body?.messages);
  if (!messages) return errorResponse(400, "No message provided.");

  let groqRes;
  try {
    groqRes = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        temperature: 0.4,
        max_tokens: 600,
        stream: true,
      }),
    });
  } catch (err) {
    console.error("Groq request failed:", err);
    return errorResponse(502, "Couldn't reach the AI service.");
  }

  if (!groqRes.ok || !groqRes.body) {
    const detail = await groqRes.text().catch(() => "");
    console.error("Groq error", groqRes.status, detail);
    if (groqRes.status === 429) {
      return errorResponse(429, "The assistant is busy right now — please try again shortly.");
    }
    return errorResponse(502, "The AI service returned an error.");
  }

  // Groq streams Server-Sent Events; convert them to a plain text stream.
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const textStream = new ReadableStream({
    async start(controller) {
      const reader = groqRes.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop(); // keep any partial line for the next chunk
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const delta = JSON.parse(data).choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {
              // ignore malformed keep-alive lines
            }
          }
        }
      } catch (err) {
        console.error("Stream error:", err);
        controller.enqueue(encoder.encode("\n\n[Connection interrupted — please try again.]"));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(textStream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}

export const config = { path: "/api/chat" };
