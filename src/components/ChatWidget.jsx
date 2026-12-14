import React, { useEffect, useRef, useState } from "react";
import { FiMessageCircle, FiX, FiSend } from "react-icons/fi";
import { FaBrain } from "react-icons/fa";

const GREETING = {
  role: "assistant",
  content:
    "Hi! 👋 I'm Ram's AI assistant. Ask me anything about his experience, projects or skills.",
};

const SUGGESTIONS = [
  "What does Ram do at Claribel.ai?",
  "Tell me about the RAG project",
  "What's his tech stack?",
  "How can I contact Ram?",
];

const FALLBACK_ERROR =
  "Sorry, I couldn't respond just now. You can reach Ram directly at ramkumarsha93835@gmail.com.";

// The model sometimes still answers in Markdown; strip its symbols so replies read as plain text.
function cleanText(text) {
  return text
    .replace(/^#{1,6}\s+/gm, "") // headings
    .replace(/^(\s*)[*-]\s+/gm, "$1• ") // "* item" / "- item" -> "• item"
    .replace(/\*/g, "") // bold / italic asterisks
    .replace(/`/g, ""); // inline code
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  // Scroll only the message list (scrollIntoView would also scroll the page on mobile).
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  // Autofocus only with a mouse/trackpad: on phones it pops the keyboard over the panel.
  useEffect(() => {
    if (open && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [open]);

  // On phones the panel is full-screen: stop the page behind it from scrolling.
  useEffect(() => {
    if (!open || window.matchMedia("(min-width: 640px)").matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const updateLastAssistant = (updater) =>
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, content: updater(last.content) };
      return next;
    });

  async function sendMessage(text) {
    const content = text.trim();
    if (!content || loading) return;

    const history = [...messages, { role: "user", content }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The greeting is UI-only, so it isn't sent to the model.
        body: JSON.stringify({ messages: history.filter((m) => m !== GREETING) }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || FALLBACK_ERROR);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        updateLastAssistant((prev) => prev + chunk);
      }
      updateLastAssistant((prev) => prev || FALLBACK_ERROR);
    } catch (err) {
      updateLastAssistant(() => err.message || FALLBACK_ERROR);
    } finally {
      setLoading(false);
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const showSuggestions = messages.length === 1 && !loading;

  return (
    <>
      {/* Chat panel */}
      {open && (
        <div
          className="fixed z-[60] inset-0 h-[100dvh] sm:inset-auto sm:bottom-24 sm:right-6 sm:w-[380px] sm:h-[min(560px,calc(100dvh-8rem))] flex flex-col sm:rounded-2xl overflow-hidden"
          style={{
            background: "linear-gradient(145deg, #0d1526, #0a1020)",
            border: "1px solid rgba(59,130,246,0.25)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.6), 0 0 30px rgba(59,130,246,0.15)",
          }}
          role="dialog"
          aria-label="Chat with Ram's AI assistant"
        >
          {/* Header */}
          <div
            className="flex items-center justify-between px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-3"
            style={{
              background: "linear-gradient(135deg, rgba(59,130,246,0.18), rgba(6,182,212,0.1))",
              borderBottom: "1px solid rgba(59,130,246,0.2)",
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white"
                style={{ background: "linear-gradient(135deg, #3b82f6, #06b6d4)" }}
              >
                <FaBrain size={16} />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Ask about Ram</p>
                <p className="text-xs flex items-center gap-1.5" style={{ color: "#34d399" }}>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                  AI assistant · online
                </p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="text-gray-400 hover:text-white transition-colors p-2 -mr-1"
              aria-label="Close chat"
            >
              <FiX size={20} />
            </button>
          </div>

          {/* Messages */}
          <div
            ref={listRef}
            className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3"
          >
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className="max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words"
                  style={
                    m.role === "user"
                      ? {
                          background: "linear-gradient(135deg, #3b82f6, #2563eb)",
                          color: "white",
                          borderBottomRightRadius: "6px",
                        }
                      : {
                          background: "rgba(255,255,255,0.05)",
                          border: "1px solid rgba(255,255,255,0.08)",
                          color: "#e2e8f0",
                          borderBottomLeftRadius: "6px",
                        }
                  }
                >
                  {(m.role === "assistant" ? cleanText(m.content) : m.content) || (
                    <span className="flex gap-1 py-1" aria-label="Assistant is typing">
                      {[0, 150, 300].map((d) => (
                        <span
                          key={d}
                          className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce"
                          style={{ animationDelay: `${d}ms` }}
                        />
                      ))}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {showSuggestions && (
              <div className="flex flex-wrap gap-2 pt-1">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => sendMessage(s)}
                    className="text-xs px-3 py-1.5 rounded-full transition-colors hover:text-white"
                    style={{
                      background: "rgba(59,130,246,0.1)",
                      border: "1px solid rgba(59,130,246,0.25)",
                      color: "#93c5fd",
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3"
            style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about projects, skills, experience…"
              maxLength={1000}
              disabled={loading}
              className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white placeholder-gray-500 px-3 py-2.5 rounded-xl outline-none focus:ring-1 focus:ring-blue-500/50"
              style={{
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white transition-opacity disabled:opacity-40"
              style={{ background: "linear-gradient(135deg, #3b82f6, #06b6d4)" }}
              aria-label="Send message"
            >
              <FiSend size={16} />
            </button>
          </form>
        </div>
      )}

      {/* Floating button */}
      <button
        onClick={() => setOpen((o) => !o)}
        className={`${open ? "hidden sm:flex" : "flex"} fixed z-50 bottom-6 right-4 sm:right-6 w-14 h-14 rounded-full items-center justify-center text-white transition-transform hover:scale-105`}
        style={{
          background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
          boxShadow: "0 8px 25px rgba(59,130,246,0.45)",
        }}
        aria-label={open ? "Close chat" : "Chat with Ram's AI assistant"}
      >
        {open ? <FiX size={24} /> : <FiMessageCircle size={24} />}
      </button>
    </>
  );
}
