import type { IncomingMessage } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { DIVOOM_LOOKUP_URL, isHomeNetworkIp } from "./src/divoom";

const readBody = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
};

// In a desktop browser, the page can't post to the Pixoo or to Divoom's lookup
// itself, so the dev server forwards those two kinds of request:
//   POST /api/pixoo/<ip>      -> http://<ip>/post (home-network addresses only)
//   POST /api/divoom-lookup   -> Divoom's lookup service
// (The phone app posts to both directly.)
const forwardForBrowser = (): Plugin => ({
  name: "forward-for-browser",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const pixooIp = req.url?.match(/^\/api\/pixoo\/([\d.]+)$/)?.[1];
      const isLookup = req.url === "/api/divoom-lookup";
      if (req.method !== "POST" || !(isLookup || isHomeNetworkIp(pixooIp))) return next();
      try {
        const response = await fetch(isLookup ? DIVOOM_LOOKUP_URL : `http://${pixooIp}/post`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: await readBody(req),
          signal: AbortSignal.timeout(5000),
        });
        res.statusCode = response.status;
        res.setHeader("Content-Type", "application/json");
        res.end(await response.text());
      } catch (error) {
        res.statusCode = 502;
        res.end(JSON.stringify({ error: String(error) }));
      }
    });
  },
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), forwardForBrowser()],
  // Relative asset paths, so the built files load inside the Android app.
  base: "./",
  server: { host: true },
});
