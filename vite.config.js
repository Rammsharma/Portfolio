import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { Readable } from "node:stream";

// Runs the Netlify chat function inside `npm run dev`, so /api/chat works locally
// without installing the Netlify CLI. Not used in production builds.
function localChatApi() {
  return {
    name: "local-chat-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/chat", async (req, res) => {
        try {
          const { default: handler } = await server.ssrLoadModule(
            "/netlify/functions/chat.mjs"
          );
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const request = new Request(`http://localhost${req.originalUrl}`, {
            method: req.method,
            headers: { "content-type": req.headers["content-type"] || "application/json" },
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          });
          const response = await handler(request, { ip: req.socket.remoteAddress });
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          if (response.body) Readable.fromWeb(response.body).pipe(res);
          else res.end();
        } catch (err) {
          console.error("[local-chat-api]", err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Local chat API failed." }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Make GROQ_API_KEY from .env.local available to the local function.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [react(), localChatApi()],
  };
});
