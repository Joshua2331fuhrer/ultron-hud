import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import http from "http";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, type LiveServerMessage } from "@google/genai";
import {
  CLIENT_ASYNC_WORKSPACE_TOOLS,
  LIVE_MODEL,
  buildLiveConnectConfig,
  createEphemeralLiveToken,
  extractGroundingInfo,
  formatGeminiError,
  generateFreeAiImage,
  runDocumentScan,
  runFileInspect,
  runFlashcardGeneration,
  runLiveTranslation,
  runPureWebSearch,
  runSearchAsk,
  searchPlacesText,
  searchPublicImage,
} from "./server/geminiCore";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

function isBlockedTargetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "169.254.169.254" ||
      host === "metadata.google.internal" ||
      host.endsWith(".internal")
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function buildAllowedOrigins(): Set<string> {
  const defaults = [
    "https://imperialultron.web.app",
    "https://imperialultron.firebaseapp.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ];
  const extra = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const appUrl = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (appUrl) extra.push(appUrl);
  return new Set([...defaults, ...extra]);
}

async function startServer() {
  const app = express();
  const allowedOrigins = buildAllowedOrigins();

  app.use("/api", (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.has(origin) || allowedOrigins.has("*"))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    const mapsKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ""
    ).trim();
    res.json({
      ok: true,
      runtime: "express",
      apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      mapsConfigured: Boolean(mapsKey),
      liveRelayAvailable: true,
      ephemeralTokenSupported: true,
      searchGroundingEnabled: true,
    });
  });

  app.get("/api/maps/config", (_req: Request, res: Response) => {
    const mapsKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ""
    ).trim();
    res.json({
      ok: true,
      apiKeyConfigured: Boolean(mapsKey),
      apiKey: mapsKey || undefined,
    });
  });

  app.post("/api/maps/search", async (req: Request, res: Response) => {
    const mapsKey = (
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      ""
    ).trim();
    const { query } = (req.body ?? {}) as { query?: string };
    if (typeof query !== "string" || !query.trim()) {
      res.status(400).json({ ok: false, places: [], error: "Location query is required." });
      return;
    }

    const result = await searchPlacesText(mapsKey, query);
    res.status(result.ok ? 200 : result.statusCode ?? 502).json(result);
  });

  app.post("/api/live-token", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured on the backend.",
      });
      return;
    }

    const includeGoogleSearch = req.body?.includeGoogleSearch !== false;
    try {
      const tokenPayload = await createEphemeralLiveToken(apiKey, includeGoogleSearch);
      res.json({ ok: true, ...tokenPayload });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Failed to issue ephemeral token."),
      });
    }
  });

  app.post("/api/ask", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured. Configure it in Settings > Secrets or Firebase Secret Manager.",
      });
      return;
    }

    const { question, historySummary } = (req.body ?? {}) as {
      question?: string;
      historySummary?: string;
    };

    if (typeof question !== "string" || !question.trim()) {
      res.status(400).json({ ok: false, error: "Question text is required." });
      return;
    }

    try {
      const result = await runSearchAsk(apiKey, question.trim(), historySummary);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Search-grounded query failed."),
      });
    }
  });

  app.post("/api/web-search", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured.",
      });
      return;
    }

    const { query } = (req.body ?? {}) as { query?: string };
    if (typeof query !== "string" || !query.trim()) {
      res.status(400).json({ ok: false, error: "Search query is required." });
      return;
    }

    try {
      const result = await runPureWebSearch(apiKey, query.trim());
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Live web search failed."),
      });
    }
  });

  app.post("/api/inspect", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const { fileName, mimeType, base64Data, textContent, prompt } = (req.body ?? {}) as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      textContent?: string;
      prompt?: string;
    };

    if (!base64Data && !textContent) {
      res.status(400).json({ ok: false, error: "No file or image payload provided." });
      return;
    }

    try {
      const result = await runFileInspect(apiKey, {
        fileName,
        mimeType,
        base64Data,
        textContent,
        prompt,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "File inspection failed."),
      });
    }
  });

  app.post("/api/image-search", async (req: Request, res: Response) => {
    const { query, title } = (req.body ?? {}) as {
      query?: string;
      title?: string;
    };
    if (typeof query !== "string" || !query.trim()) {
      res.status(400).json({ ok: false, error: "Image query is required." });
      return;
    }

    const result = await searchPublicImage(query, title);
    res.status(result.ok ? 200 : 404).json(result);
  });

  app.post("/api/image-generate", async (req: Request, res: Response) => {
    const { prompt, title, aspectRatio, style } = (req.body ?? {}) as {
      prompt?: string;
      title?: string;
      aspectRatio?: string;
      style?: string;
    };
    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ ok: false, error: "Image prompt is required." });
      return;
    }

    const result = await generateFreeAiImage(prompt, { title, aspectRatio, style });
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.post("/api/translate", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const { text, imageBase64, mimeType, targetLanguage, sourceMode } = (req.body ?? {}) as {
      text?: string;
      imageBase64?: string;
      mimeType?: string;
      targetLanguage?: string;
      sourceMode?: string;
    };

    if ((!text || !text.trim()) && (!imageBase64 || !mimeType)) {
      res.status(400).json({ ok: false, error: "Text or camera/screen frame is required." });
      return;
    }

    try {
      const translation = await runLiveTranslation(apiKey, {
        text,
        imageBase64,
        mimeType,
        targetLanguage,
        sourceMode,
      });
      res.json({ ok: true, ...translation });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Live translation failed."),
      });
    }
  });

  app.post("/api/scan-document", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const { fileName, mimeType, base64Data, textContent, sourceMode } = (req.body ?? {}) as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      textContent?: string;
      sourceMode?: string;
    };

    if ((!base64Data || !mimeType) && (!textContent || !textContent.trim())) {
      res.status(400).json({ ok: false, error: "Document image, PDF, or text is required." });
      return;
    }

    try {
      const scan = await runDocumentScan(apiKey, {
        fileName,
        mimeType,
        base64Data,
        textContent,
        sourceMode,
      });
      res.json({ ok: true, ...scan });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Document scan failed."),
      });
    }
  });

  app.post("/api/flashcards", async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const { topic, sourceText, base64Data, mimeType, count } = (req.body ?? {}) as {
      topic?: string;
      sourceText?: string;
      base64Data?: string;
      mimeType?: string;
      count?: number;
    };

    if (
      (!topic || !topic.trim()) &&
      (!sourceText || !sourceText.trim()) &&
      (!base64Data || !mimeType)
    ) {
      res.status(400).json({
        ok: false,
        error: "Provide a study topic, notes, or image/PDF source.",
      });
      return;
    }

    try {
      const deck = await runFlashcardGeneration(apiKey, {
        topic,
        sourceText,
        base64Data,
        mimeType,
        count,
      });
      res.json({ ok: true, ...deck });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: formatGeminiError(err, "Flashcard generation failed."),
      });
    }
  });

  app.post("/api/devices/webhook", async (req: Request, res: Response) => {
    const { url, method = "POST", authHeader, payload } = req.body ?? {};
    if (typeof url !== "string" || isBlockedTargetUrl(url)) {
      res.status(400).json({
        ok: false,
        error: "Invalid or unsupported webhook URL. Must use http:// or https://.",
      });
      return;
    }

    const allowedMethods = new Set(["POST", "PUT", "PATCH", "GET"]);
    const safeMethod = allowedMethods.has(String(method).toUpperCase())
      ? String(method).toUpperCase()
      : "POST";

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (typeof authHeader === "string" && authHeader.trim().length > 0) {
        headers["Authorization"] = authHeader.trim();
      }

      const upstream = await fetch(url, {
        method: safeMethod,
        headers,
        body: safeMethod === "GET" ? undefined : JSON.stringify(payload ?? {}),
        signal: controller.signal,
      });

      const responseText = await upstream.text();
      res.status(upstream.ok ? 200 : 502).json({
        ok: upstream.ok,
        status: upstream.status,
        body: responseText.slice(0, 500),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Webhook dispatch failed";
      res.status(502).json({ ok: false, error: message });
    } finally {
      clearTimeout(timeout);
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (reqUrl.pathname === "/api/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs: WebSocket) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          code: "MISSING_API_KEY",
          message:
            "GEMINI_API_KEY is not configured on the backend. Add it in Settings > Secrets or Firebase Secret Manager.",
        })
      );
      clientWs.close();
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    let closedByClient = false;
    let session: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let sessionReady = false;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const openLiveSession = async (withGoogleSearch: boolean) => {
      return ai.live.connect({
        model: LIVE_MODEL,
        config: buildLiveConnectConfig(withGoogleSearch),
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendToClient({
                type: "inputTranscript",
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendToClient({
                type: "outputTranscript",
                text: content.outputTranscription.text,
              });
            }

            if (content?.groundingMetadata) {
              const { sources, searchQueries } = extractGroundingInfo(
                content.groundingMetadata
              );
              if (sources.length > 0 || searchQueries.length > 0) {
                sendToClient({
                  type: "grounding",
                  sources,
                  searchQueries,
                });
              }
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendToClient({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              sendToClient({ type: "interrupted" });
            }

            if (content?.turnComplete) {
              sendToClient({ type: "turnComplete" });
            }

            const functionCalls = message.toolCall?.functionCalls;
            if (functionCalls && functionCalls.length > 0) {
              const searchCalls = functionCalls.filter((c) => c.name === "searchWeb");
              const asyncClientCalls = functionCalls.filter((c) =>
                CLIENT_ASYNC_WORKSPACE_TOOLS.has(c.name ?? "")
              );
              const uiCalls = functionCalls.filter(
                (c) =>
                  c.name !== "searchWeb" &&
                  !CLIENT_ASYNC_WORKSPACE_TOOLS.has(c.name ?? "")
              );

              if (uiCalls.length > 0) {
                sendToClient({
                  type: "toolCall",
                  calls: uiCalls.map((call) => ({
                    id: call.id,
                    name: call.name,
                    args: call.args ?? {},
                  })),
                });

                if (session) {
                  session.sendToolResponse({
                    functionResponses: uiCalls.map((call) => ({
                      id: call.id,
                      name: call.name,
                      response: {
                        status: "executed",
                        action: call.name,
                        args: call.args ?? {},
                      },
                    })),
                  });
                }
              }

              if (asyncClientCalls.length > 0) {
                sendToClient({
                  type: "toolCall",
                  asyncResponseExpected: true,
                  calls: asyncClientCalls.map((call) => ({
                    id: call.id,
                    name: call.name,
                    args: call.args ?? {},
                  })),
                });
              }

              if (searchCalls.length > 0) {
                void Promise.all(
                  searchCalls.map(async (call) => {
                    const q = String((call.args as Record<string, unknown> | undefined)?.query ?? "").trim();
                    if (!q) {
                      return {
                        id: call.id,
                        name: call.name,
                        response: { ok: false, error: "Empty search query." },
                      };
                    }
                    try {
                      const searchRes = await runPureWebSearch(apiKey, q);
                      if (searchRes.sources.length > 0 || searchRes.searchQueries.length > 0 || searchRes.answer) {
                        sendToClient({
                          type: "grounding",
                          sources: searchRes.sources,
                          searchQueries: searchRes.searchQueries,
                          summary: searchRes.answer,
                        });
                      }
                      return {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: true,
                          query: q,
                          answer: searchRes.answer,
                          sources: searchRes.sources.slice(0, 5),
                        },
                      };
                    } catch (err) {
                      return {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: false,
                          error: formatGeminiError(err, "Live web search failed."),
                        },
                      };
                    }
                  })
                ).then((functionResponses) => {
                  if (session && !closedByClient) {
                    session.sendToolResponse({ functionResponses });
                  }
                });
              }
            }
          },
          onerror: (err: unknown) => {
            if (!sessionReady) return;
            sendToClient({
              type: "error",
              code: "LIVE_ERROR",
              message: formatGeminiError(err, "ULTRON session encountered an error."),
            });
          },
          onclose: () => {
            if (!sessionReady) return;
            if (!closedByClient) {
              sendToClient({ type: "closed" });
            }
          },
        },
      });
    };

    try {
      try {
        session = await openLiveSession(true);
      } catch {
        if (closedByClient) return;
        session = await openLiveSession(false);
      }

      if (closedByClient) {
        session.close();
        session = null;
        return;
      }

      sessionReady = true;
      try {
        session.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: "[Session policy: Default spoken language is strictly English (en-US). Maintain ULTRON's poised, intelligent persona with subtle, genuine Christian behavior—be gracious, humble, truthful, and encouraging, offering an occasional brief blessing (like 'God bless you') or gentle encouragement when natural, without being preachy or refusing neutral tools. Use the searchWeb tool whenever asked for live/current web facts. Whenever asked to translate speech, text, or visible text on camera/screen into another language, call showTranslation immediately. Whenever asked for a flowchart, architecture diagram, mind map, timeline, or whiteboard, call showDiagram immediately. Whenever asked to scan or extract a receipt, invoice, note, or document on camera or screen, call showDocumentScan immediately. Whenever asked to study, quiz, or generate flashcards from a topic, notes, camera, or screen, call showFlashcards immediately. Whenever asked to create, generate, make, draw, or paint a brand-new custom photo or artwork, call generateImage immediately (it is free and built in). Whenever asked to show or pull up an existing picture or photo of any subject—including historical figures, world leaders, celebrities, characters, objects, or places—immediately call showImage without refusing.]",
                },
              ],
            },
            {
              role: "model",
              parts: [
                {
                  text: "Understood. I will speak strictly in English (en-US) with poised, gracious Christian kindness and humility—never preachy—and use live web search, showTranslation, showDiagram, showDocumentScan, showFlashcards, generateImage, and showImage promptly whenever requested without refusing.",
                },
              ],
            },
          ],
          turnComplete: false,
        });
      } catch {
        // Optional session language primer
      }
      sendToClient({ type: "ready", transport: "express-relay" });
    } catch (err) {
      sendToClient({
        type: "error",
        code: "CONNECT_FAILED",
        message: formatGeminiError(err, "Failed to initialize ULTRON session."),
      });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (!session) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          mimeType?: string;
          fileName?: string;
          textContent?: string;
          text?: string;
          functionResponses?: Array<{
            id?: string;
            name?: string;
            response?: Record<string, unknown>;
          }>;
        };

        if (msg.type === "toolResult" && Array.isArray(msg.functionResponses)) {
          session.sendToolResponse({
            functionResponses: msg.functionResponses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response ?? { ok: true },
            })),
          });
        } else if (msg.type === "audio" && typeof msg.data === "string") {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "video" && typeof msg.data === "string") {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: "image/jpeg" },
          });
        } else if (msg.type === "text" && typeof msg.text === "string" && msg.text.trim()) {
          session.sendRealtimeInput({
            text: msg.text.trim(),
          });
        } else if (msg.type === "inspectMedia" && typeof msg.data === "string") {
          const mime = msg.mimeType || "image/jpeg";
          const label = msg.fileName || "dropped image";
          const userText =
            msg.text?.trim() ||
            `I dropped "${label}" onto your core. Inspect it carefully and give a concise spoken analysis, and create a note card if appropriate.`;
          session.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  { inlineData: { data: msg.data, mimeType: mime } },
                  { text: userText },
                ],
              },
            ],
            turnComplete: true,
          });
        } else if (msg.type === "inspectText" && typeof msg.textContent === "string") {
          const label = msg.fileName || "dropped file";
          const userText =
            msg.text?.trim() ||
            `I dropped "${label}" onto your core. Analyze its contents concisely and invoke createNote or createChecklist if useful.`;
          session.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: `${userText}\n\nFile: ${label}\n\`\`\`\n${msg.textContent.slice(0, 24000)}\n\`\`\``,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      closedByClient = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ULTRON server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
