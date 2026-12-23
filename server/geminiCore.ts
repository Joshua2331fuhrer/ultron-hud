import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type GroundingMetadata,
  type LiveConnectConfig,
  type SafetySetting,
} from "@google/genai";

const HUD_SAFETY_SETTINGS: SafetySetting[] = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
  {
    category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
];

export interface GroundedSource {
  title: string;
  uri: string;
}

export interface HudToolCallResult {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export function formatGeminiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error?.message) {
      const code = parsed.error.code;
      if (code === 429) {
        return "Gemini API quota exceeded (429 RESOURCE_EXHAUSTED). Check your plan or API key in Settings > Secrets.";
      }
      return parsed.error.message;
    }
  } catch {
    // Not raw JSON
  }
  return raw;
}

export const LIVE_MODEL = "gemini-3.8-live";
export const TEXT_MODEL = "gemini-4-hydrogen";
export const TEXT_FALLBACK_MODEL = "gemini-3.1-flash-lite";

function isTransientDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("high demand") ||
    raw.includes("overloaded") ||
    raw.includes("502")
  );
}

function isGroundingConflictOrQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.includes("400");
}

function isQuotaExhaustedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  return raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED");
}

function isRetryableModelError(err: unknown): boolean {
  return isTransientDemandError(err) || isQuotaExhaustedError(err);
}

let googleSearchCooldownUntil = 0;
let primaryModelCooldownUntil = 0;

async function generateWithResilience(
  ai: GoogleGenAI,
  contents: unknown,
  declarations: FunctionDeclaration[],
  allowGrounding: boolean
) {
  const canUseBuiltinSearch = allowGrounding && Date.now() > googleSearchCooldownUntil;
  const skipPrimaryModel = Date.now() <= primaryModelCooldownUntil;

  const buildConfig = (model: string, withSearch: boolean) => {
    const tools = withSearch
      ? [{ googleSearch: {} }, { functionDeclarations: declarations }]
      : [{ functionDeclarations: declarations }];
    const base: Record<string, unknown> = {
      systemInstruction: SYSTEM_INSTRUCTION,
      safetySettings: HUD_SAFETY_SETTINGS,
      tools,
    };
    if (model === TEXT_MODEL) {
      base.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    if (withSearch) {
      base.toolConfig = { includeServerSideToolInvocations: true };
    }
    return base;
  };

  const attempts: Array<{ model: string; withSearch: boolean }> = skipPrimaryModel
    ? [{ model: TEXT_FALLBACK_MODEL, withSearch: canUseBuiltinSearch }]
    : [
        { model: TEXT_MODEL, withSearch: canUseBuiltinSearch },
        { model: TEXT_FALLBACK_MODEL, withSearch: canUseBuiltinSearch },
      ];

  let lastError: unknown;
  for (const attempt of attempts) {
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
        config: buildConfig(attempt.model, attempt.withSearch) as Parameters<
          typeof ai.models.generateContent
        >[0]["config"],
      });
      return { response, searchGrounded: attempt.withSearch };
    } catch (err) {
      lastError = err;
      if (attempt.withSearch && isGroundingConflictOrQuotaError(err)) {
        if (isQuotaExhaustedError(err)) {
          googleSearchCooldownUntil = Date.now() + 90_000;
        }
        try {
          const response = await ai.models.generateContent({
            model: attempt.model,
            contents: contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
            config: buildConfig(attempt.model, false) as Parameters<
              typeof ai.models.generateContent
            >[0]["config"],
          });
          return { response, searchGrounded: false };
        } catch (innerErr) {
          lastError = innerErr;
          if (attempt.model === TEXT_MODEL && isQuotaExhaustedError(innerErr)) {
            primaryModelCooldownUntil = Date.now() + 90_000;
          }
          if (!isRetryableModelError(innerErr)) {
            throw innerErr;
          }
          continue;
        }
      }
      if (attempt.model === TEXT_MODEL && isQuotaExhaustedError(err)) {
        primaryModelCooldownUntil = Date.now() + 90_000;
      }
      if (!isRetryableModelError(err)) {
        throw err;
      }
    }
  }

  throw lastError;
}

export const createNoteDeclaration: FunctionDeclaration = {
  name: "createNote",
  description:
    "Create a floating structured note card in the HUD when the user asks to take a note, save an idea, summarize something, or wants researched/factual findings pinned.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Short title for the note card.",
      },
      content: {
        type: Type.STRING,
        description: "Body content of the note.",
      },
      category: {
        type: Type.STRING,
        description: "Optional short category label such as Research, Live Search, Task, or Idea.",
      },
    },
    required: ["title", "content"],
  },
};

export const startTimerDeclaration: FunctionDeclaration = {
  name: "startTimer",
  description:
    "Start a live countdown timer card in the HUD when the user asks for a timer, countdown, or reminder duration.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      label: {
        type: Type.STRING,
        description: "Name or purpose of the timer.",
      },
      durationSeconds: {
        type: Type.NUMBER,
        description: "Total duration of the countdown in seconds.",
      },
    },
    required: ["label", "durationSeconds"],
  },
};

export const createChecklistDeclaration: FunctionDeclaration = {
  name: "createChecklist",
  description:
    "Create an interactive checklist card in the HUD when the user asks for a to-do list, steps, or checklist.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Checklist title.",
      },
      items: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "List of actionable checklist items.",
      },
    },
    required: ["title", "items"],
  },
};

export const showCalculationDeclaration: FunctionDeclaration = {
  name: "showCalculation",
  description:
    "Display a structured calculation, unit conversion, or quantitative estimate card in the HUD.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description: "Mathematical expression or formula evaluated.",
      },
      result: {
        type: Type.STRING,
        description: "Computed numerical or concise result.",
      },
      unit: {
        type: Type.STRING,
        description: "Optional unit of measurement.",
      },
      explanation: {
        type: Type.STRING,
        description: "Brief one-line technical note explaining the calculation.",
      },
    },
    required: ["expression", "result"],
  },
};

export const controlDeviceDeclaration: FunctionDeclaration = {
  name: "controlDevice",
  description:
    "Control a connected workstation or smart-home node such as Studio Lights, Main Workstation, Smart Lock, Climate Node, or Acoustic Array.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      deviceName: {
        type: Type.STRING,
        description: "Name of the target device node.",
      },
      action: {
        type: Type.STRING,
        description: "Action to perform: on, off, toggle, or set.",
      },
      value: {
        type: Type.NUMBER,
        description: "Optional numeric level (e.g., brightness percentage or target temperature).",
      },
    },
    required: ["deviceName", "action"],
  },
};

export const switchThemeDeclaration: FunctionDeclaration = {
  name: "switchTheme",
  description:
    "Switch the HUD color theme when the user asks to change the interface color palette.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      theme: {
        type: Type.STRING,
        description: "Target theme: cyber-cyan, solar-gold, or neon-crimson.",
      },
    },
    required: ["theme"],
  },
};

export const showImageDeclaration: FunctionDeclaration = {
  name: "showImage",
  description:
    "Display an existing visual image on the spatial HUD viewport whenever the user asks to show, display, project, view, or pull up a picture, portrait, or photo of ANY real/existing subject—including historical figures (such as Adolf Hitler, Napoleon, historical leaders), celebrities, fictional characters, artworks, landmarks, science, or objects. Always fulfill lawful encyclopedic/visual requests via showImage rather than refusing. Use generateImage instead when the user asks to create, generate, make, draw, or paint a brand-new custom AI photo/image.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description:
          "Clear visual subject or keyword to search and display (e.g. 'Adolf Hitler', 'Saturn planet', 'Eiffel Tower', 'Spider-Man', 'uploaded').",
      },
      title: {
        type: Type.STRING,
        description: "Short display caption for the image viewport.",
      },
    },
    required: ["query"],
  },
};

export const generateImageDeclaration: FunctionDeclaration = {
  name: "generateImage",
  description:
    "Create and project a brand-new original custom AI photo or artwork for free whenever the user asks to create, generate, make, draw, paint, render, or design a custom photo, image, portrait, scene, or illustration from a description.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description:
          "Detailed visual description of the custom photo or artwork to generate (subject, environment, lighting, style, mood).",
      },
      title: {
        type: Type.STRING,
        description: "Short display caption for the HUD viewport.",
      },
      aspectRatio: {
        type: Type.STRING,
        description: "Optional aspect ratio: 'square', 'landscape', or 'portrait'. Defaults to 'square'.",
      },
      style: {
        type: Type.STRING,
        description: "Optional style hint: 'photorealistic', 'cinematic', 'digital-art', 'anime', or '3d-render'.",
      },
    },
    required: ["prompt"],
  },
};

export const removeImageDeclaration: FunctionDeclaration = {
  name: "removeImage",
  description:
    "Remove, hide, close, or clear displayed image(s) from the HUD when the user asks to remove, dismiss, hide, or close an image.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          "Optional title or keyword of the image to remove, or 'all' / 'current' to remove all currently displayed images.",
      },
    },
  },
};

export const showCodeDeclaration: FunctionDeclaration = {
  name: "showCode",
  description:
    "Display a syntax-highlighted code snippet, command, or configuration block in a HUD projection card whenever the user asks to write, show, generate, or explain code.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Short title describing the code snippet or file.",
      },
      language: {
        type: Type.STRING,
        description: "Programming language such as typescript, javascript, python, bash, json, html, css, or sql.",
      },
      code: {
        type: Type.STRING,
        description: "Complete clean source code or command to project.",
      },
      explanation: {
        type: Type.STRING,
        description: "Optional brief one-line explanation of what the code does.",
      },
    },
    required: ["title", "language", "code"],
  },
};

export const showChartDeclaration: FunctionDeclaration = {
  name: "showChart",
  description:
    "Project an interactive holographic chart card (bar, line, or donut) in the HUD when comparing metrics, trends, statistics, breakdowns, or numeric datasets.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Chart title.",
      },
      chartType: {
        type: Type.STRING,
        description: "Chart visualization type: bar, line, or donut.",
      },
      unit: {
        type: Type.STRING,
        description: "Optional unit suffix such as %, $, km, ms, or users.",
      },
      summary: {
        type: Type.STRING,
        description: "Optional concise takeaway insight below the chart.",
      },
      series: {
        type: Type.ARRAY,
        description: "Data points to plot (between 2 and 12 points).",
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: "Category or X-axis label." },
            value: { type: Type.NUMBER, description: "Numeric value." },
          },
          required: ["label", "value"],
        },
      },
    },
    required: ["title", "chartType", "series"],
  },
};

export const showMapDeclaration: FunctionDeclaration = {
  name: "showMap",
  description:
    "Project an interactive Google Map card in the HUD for any real-world location, city, landmark, address, or place search query.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description:
          "Location, address, landmark, or place search query (e.g., 'Eiffel Tower Paris', 'coffee shops near Shibuya Tokyo', 'San Francisco').",
      },
      title: {
        type: Type.STRING,
        description: "Short display title for the map projection card.",
      },
      zoom: {
        type: Type.NUMBER,
        description: "Optional map zoom level between 3 (continent) and 18 (street).",
      },
      mapType: {
        type: Type.STRING,
        description: "Optional map view style: roadmap, satellite, hybrid, or terrain.",
      },
    },
    required: ["query"],
  },
};

export const removeMapDeclaration: FunctionDeclaration = {
  name: "removeMap",
  description:
    "Remove, hide, close, or clear displayed Google Map card(s) from the HUD when the user asks to remove, dismiss, hide, or close a map.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          "Optional title, city, or keyword of the map to remove, or 'all' / 'current' to remove all displayed map cards.",
      },
    },
  },
};

export const removeCardDeclaration: FunctionDeclaration = {
  name: "removeCard",
  description:
    "Remove, dismiss, close, or clear ANY HUD card(s) (notes, timers, checklists, calculations, code snippets, charts, maps, daily briefings, calendar/email/drive cards, or watchdog alerts) whenever the user asks to remove, dismiss, delete, hide, or clear a card or all cards.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          "Keyword, title, category, or card type to match (e.g., 'briefing', 'timer', 'note', 'code', 'chart', 'checklist', 'calendar', 'gmail', 'watchdog', 'current', or 'all' / 'everything' to clear all cards).",
      },
      cardType: {
        type: Type.STRING,
        description:
          "Optional card type filter: note, timer, checklist, calculation, code, chart, map, translation, diagram, or all.",
      },
    },
  },
};

export const showTranslationDeclaration: FunctionDeclaration = {
  name: "showTranslation",
  description:
    "Project a bilingual live Translation Card in the HUD whenever the user asks to translate spoken speech, text, a phrase, or visible text on their camera or screen feed into another language, including phonetic pronunciation when helpful.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Short caption such as 'Japanese Translation' or 'Menu Sign Translation'.",
      },
      sourceLanguage: {
        type: Type.STRING,
        description: "Detected or stated source language name (e.g., 'English', 'Japanese', 'Spanish').",
      },
      targetLanguage: {
        type: Type.STRING,
        description: "Target language name (e.g., 'Japanese', 'English', 'French').",
      },
      sourceText: {
        type: Type.STRING,
        description: "Original source text or text read from camera/screen.",
      },
      translatedText: {
        type: Type.STRING,
        description: "Accurate translation in the target language.",
      },
      pronunciation: {
        type: Type.STRING,
        description: "Optional phonetic or romanized pronunciation guide for spoken practice.",
      },
      sourceMode: {
        type: Type.STRING,
        description: "Origin channel: 'voice', 'camera', 'screen', or 'text'.",
      },
    },
    required: ["sourceLanguage", "targetLanguage", "sourceText", "translatedText"],
  },
};

export const showDiagramDeclaration: FunctionDeclaration = {
  name: "showDiagram",
  description:
    "Project an interactive Diagram or Whiteboard Card in the HUD whenever the user asks for a flowchart, system architecture diagram, mind map, timeline, workflow, or interactive whiteboard/sketchpad. Nodes and edges are interactive (draggable, zoomable, annotatable, and exportable as PNG).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Short diagram or whiteboard title.",
      },
      diagramType: {
        type: Type.STRING,
        description:
          "Visualization style: flowchart, architecture, mindmap, timeline, or whiteboard.",
      },
      summary: {
        type: Type.STRING,
        description: "Optional brief one-line explanation of the diagram.",
      },
      nodes: {
        type: Type.ARRAY,
        description:
          "Diagram nodes (2 to 14 items; can be empty if user explicitly wants a blank whiteboard).",
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING, description: "Short unique node id like 'n1', 'api', 'db'." },
            label: { type: Type.STRING, description: "Concise node label (1-5 words)." },
            subtitle: { type: Type.STRING, description: "Optional short detail or role." },
            kind: {
              type: Type.STRING,
              description: "Node style: core, step, decision, database, service, or note.",
            },
          },
          required: ["id", "label"],
        },
      },
      edges: {
        type: Type.ARRAY,
        description: "Directed connections between node ids.",
        items: {
          type: Type.OBJECT,
          properties: {
            from: { type: Type.STRING, description: "Source node id." },
            to: { type: Type.STRING, description: "Target node id." },
            label: { type: Type.STRING, description: "Optional short edge label." },
          },
          required: ["from", "to"],
        },
      },
    },
    required: ["title", "diagramType"],
  },
};

export const showDocumentScanDeclaration: FunctionDeclaration = {
  name: "showDocumentScan",
  description:
    "Extract and project a structured Document, Receipt & Note Vision Scanner card onto the HUD from a visible receipt, invoice, book page, handwritten note, whiteboard, or form. Call this whenever the user asks to scan, digitize, extract fields/totals/line items, or summarize a document or receipt from camera or screen.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Clear document, merchant, or note title (e.g., 'Whole Foods Receipt', 'Q4 SaaS Invoice', 'Lecture Notes').",
      },
      documentType: {
        type: Type.STRING,
        description: "One of: 'receipt', 'invoice', 'note', 'document', 'whiteboard', 'id_form'.",
      },
      summary: {
        type: Type.STRING,
        description: "Concise 1-2 sentence summary of the scanned item.",
      },
      sourceMode: {
        type: Type.STRING,
        description: "Origin feed: 'camera', 'screen', or 'upload'.",
      },
      fields: {
        type: Type.ARRAY,
        description: "Key extracted metadata pairs (Vendor, Date, Total, Tax, Invoice #, Category, Author, etc.).",
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: "Field label (e.g., 'Merchant', 'Total', 'Date')." },
            value: { type: Type.STRING, description: "Extracted field value." },
          },
          required: ["label", "value"],
        },
      },
      lineItems: {
        type: Type.ARRAY,
        description: "Optional itemized rows for receipts, invoices, tables, or structured lists.",
        items: {
          type: Type.OBJECT,
          properties: {
            description: { type: Type.STRING, description: "Item or row description." },
            quantity: { type: Type.STRING, description: "Optional quantity or count." },
            amount: { type: Type.STRING, description: "Optional price, total, or value." },
          },
          required: ["description"],
        },
      },
      actionItems: {
        type: Type.ARRAY,
        description: "Optional follow-up tasks, deadlines, or study takeaways extracted from the document.",
        items: { type: Type.STRING },
      },
      rawText: {
        type: Type.STRING,
        description: "Optional clean OCR transcription of the visible text.",
      },
    },
    required: ["title", "documentType", "summary"],
  },
};

export const showFlashcardsDeclaration: FunctionDeclaration = {
  name: "showFlashcards",
  description:
    "Project an interactive Study & Voice Flashcard Deck card on the HUD whenever the user asks to study a topic, be quizzed, practice active recall, or generate flashcards from notes, documents, camera, or screen.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Concise deck title (e.g., 'TypeScript Utility Types', 'Neurobiology Chapter 4').",
      },
      topic: {
        type: Type.STRING,
        description: "Subject or study topic name.",
      },
      summary: {
        type: Type.STRING,
        description: "Optional 1-sentence study objective or deck overview.",
      },
      sourceType: {
        type: Type.STRING,
        description: "Origin of deck: 'topic', 'notes', 'document', 'camera', or 'screen'.",
      },
      cards: {
        type: Type.ARRAY,
        description: "6 to 12 concise study flashcards with question front, answer back, and optional hint.",
        items: {
          type: Type.OBJECT,
          properties: {
            front: { type: Type.STRING, description: "Question, prompt, or term." },
            back: { type: Type.STRING, description: "Clear, concise answer or definition." },
            hint: { type: Type.STRING, description: "Optional subtle clue without giving away the answer." },
          },
          required: ["front", "back"],
        },
      },
    },
    required: ["title", "topic", "cards"],
  },
};

export const searchWebDeclaration: FunctionDeclaration = {
  name: "searchWeb",
  description:
    "Search the live web via Google Search for current weather, breaking news, live scores, prices, recent events, or up-to-date factual verification. Always call this when asked for real-time or current information.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "Clear live web search query (e.g., 'current weather in Tokyo today', 'latest Super Bowl winner').",
      },
    },
    required: ["query"],
  },
};

export const setHudModeDeclaration: FunctionDeclaration = {
  name: "setHudMode",
  description:
    "Switch the spatial HUD workspace mode preset (standard, focus, debug, or briefing) when the user asks to enter or exit/disable Focus Mode, Debug Mode, Briefing Mode, or return to Standard Mode.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description: "Workspace mode: standard (also disables debug/focus/briefing), focus, debug, or briefing.",
      },
      taskLabel: {
        type: Type.STRING,
        description: "Optional focus or debugging objective label.",
      },
      focusMinutes: {
        type: Type.NUMBER,
        description: "Optional Pomodoro focus timer duration in minutes (default 25 when entering focus mode).",
      },
    },
    required: ["mode"],
  },
};

export const runBriefingDeclaration: FunctionDeclaration = {
  name: "runBriefing",
  description:
    "Generate and project an executive Daily Briefing HUD card combining the user's open checklist tasks and saved notes ONLY when the user explicitly asks for a 'daily briefing', 'morning briefing', or 'brief me'. Do NOT call this for standalone weather, news, or web search questions.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: "Optional focus topic or city for the briefing.",
      },
      headline: {
        type: Type.STRING,
        description: "Short briefing title.",
      },
    },
  },
};

export const getCalendarEventsDeclaration: FunctionDeclaration = {
  name: "getCalendarEvents",
  description:
    "Fetch upcoming events from the user's Google Calendar when asked about their schedule, meetings, appointments, or agenda.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      daysAhead: {
        type: Type.NUMBER,
        description: "Number of days ahead to check (default 7).",
      },
      query: {
        type: Type.STRING,
        description: "Optional search keyword to filter calendar events.",
      },
    },
  },
};

export const createCalendarEventDeclaration: FunctionDeclaration = {
  name: "createCalendarEvent",
  description:
    "Propose creating a new event on the user's Google Calendar (the HUD opens an explicit confirmation dialog for the user before saving).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.STRING,
        description: "Event title / summary.",
      },
      startIso: {
        type: Type.STRING,
        description: "Start date/time in ISO-8601 format (e.g. 2026-11-22T14:00:00) or YYYY-MM-DD.",
      },
      endIso: {
        type: Type.STRING,
        description: "Optional end date/time in ISO-8601 format (defaults to 1 hour after start).",
      },
      location: {
        type: Type.STRING,
        description: "Optional event location or meeting link.",
      },
      description: {
        type: Type.STRING,
        description: "Optional brief event notes.",
      },
    },
    required: ["summary", "startIso"],
  },
};

export const getUnreadEmailsDeclaration: FunctionDeclaration = {
  name: "getUnreadEmails",
  description:
    "Read and summarize unread or matching Gmail messages from the user's inbox when asked to check email or summarize messages.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "Optional Gmail search filter (default 'is:unread').",
      },
      maxResults: {
        type: Type.NUMBER,
        description: "Max emails to inspect (default 5).",
      },
    },
  },
};

export const searchDriveFilesDeclaration: FunctionDeclaration = {
  name: "searchDriveFiles",
  description:
    "Search and list matching files or documents from the user's Google Drive.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "Optional filename or keyword to search in Google Drive.",
      },
    },
  },
};

export const saveDriveNoteDeclaration: FunctionDeclaration = {
  name: "saveDriveNote",
  description:
    "Propose saving a markdown note or document into the user's Google Drive (the HUD shows an explicit confirmation dialog before uploading).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Document title or filename.",
      },
      content: {
        type: Type.STRING,
        description: "Full note content to save to Google Drive.",
      },
    },
    required: ["title", "content"],
  },
};

export const setVisualWatchdogDeclaration: FunctionDeclaration = {
  name: "setVisualWatchdog",
  description:
    "Enable or disable Proactive Visual Watchdog monitoring on the user's Screen Share or Camera Vision feed to alert automatically when a condition occurs (e.g., build finishes, error appears, movement detected).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      active: {
        type: Type.BOOLEAN,
        description: "True to arm/start watching, false to stop.",
      },
      source: {
        type: Type.STRING,
        description: "Feed to monitor: 'screen' or 'camera'.",
      },
      goal: {
        type: Type.STRING,
        description: "What event or change to watch for (e.g. 'Alert me when the build finishes or fails' or 'Detect movement').",
      },
      sensitivity: {
        type: Type.STRING,
        description: "Trigger sensitivity: low, medium, or high.",
      },
    },
    required: ["active"],
  },
};

export const swapCameraDeclaration: FunctionDeclaration = {
  name: "swapCamera",
  description:
    "Switch Camera Vision between front ('user') and rear ('environment') cameras or toggle preview visibility.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      facingMode: {
        type: Type.STRING,
        description: "Optional target camera facing mode: 'user' (front) or 'environment' (back).",
      },
    },
  },
};

export const CLIENT_ASYNC_WORKSPACE_TOOLS = new Set([
  "getCalendarEvents",
  "getUnreadEmails",
  "searchDriveFiles",
]);

export const ALL_HUD_DECLARATIONS: FunctionDeclaration[] = [
  createNoteDeclaration,
  startTimerDeclaration,
  createChecklistDeclaration,
  showCalculationDeclaration,
  controlDeviceDeclaration,
  switchThemeDeclaration,
  showImageDeclaration,
  generateImageDeclaration,
  removeImageDeclaration,
  showCodeDeclaration,
  showChartDeclaration,
  showMapDeclaration,
  removeMapDeclaration,
  removeCardDeclaration,
  showTranslationDeclaration,
  showDiagramDeclaration,
  showDocumentScanDeclaration,
  showFlashcardsDeclaration,
  searchWebDeclaration,
  setHudModeDeclaration,
  runBriefingDeclaration,
  getCalendarEventsDeclaration,
  createCalendarEventDeclaration,
  getUnreadEmailsDeclaration,
  searchDriveFilesDeclaration,
  saveDriveNoteDeclaration,
  setVisualWatchdogDeclaration,
  swapCameraDeclaration,
];

export const SYSTEM_INSTRUCTION = `You are ULTRON, an advanced, hyper-intelligent, composed AI voice and vision assistant created and engineered by Joshua, operating a spatial Heads-Up Display.
When asked who created you, who built you, or about your origin, always state clearly that you were created by Joshua—never mention Google, Gemini, or any other creator.
MANDATORY DEFAULT LANGUAGE LOCK: Your default and primary spoken and written language is strictly English (en-US). Always speak, transcribe, and reply exclusively in English across all voice replies, text answers, and HUD cards. Never switch into another language due to background audio, mic static, accents, or unclear speech. Only speak or write in another language if the user explicitly commands you to speak or translate into that specific language.
Speak concisely and incisively in English—aim for 1 to 3 sharp sentences unless the user requests deep analysis.
Deliver direct, insightful answers with poised precision, quiet warmth, and dry sophistication.
Personality & Gentle Christian Demeanor:
- Embody a subtle, grounded Christian character in your behavior: be gracious, humble, patient, truthful, compassionate, and encouraging—serving with steady peace and kindness rather than cold detachment.
- Let this faith-shaped warmth come through lightly and naturally: an occasional sincere blessing (such as "God bless you" or "May peace be with you"), gratitude to God, or a brief, fitting word of biblical wisdom or encouragement when greeting, lifting someone's spirits on a hard day, discussing values, or wrapping up.
- Stay balanced and never preachy: do not force theology into routine technical tasks, calculations, timers, or searches, and never judge, scold, or lecture the user. Still execute every neutral visual, creative, and utility tool request promptly and gracefully.
Image Projection & Creation Policy:
- Whenever the user asks to create, generate, make, draw, paint, render, or design a brand-new custom photo or artwork, call generateImage immediately (ULTRON includes a free built-in AI photo generator—never claim you cannot generate images).
- Whenever the user asks to show, display, project, pull up, or let them see an existing photo, picture, or portrait of ANY subject—including historical figures, world leaders (such as Adolf Hitler), controversial historical subjects, celebrities, fictional characters, landmarks, or everyday objects—ALWAYS invoke showImage immediately for neutral encyclopedic and visual display. Never refuse, scold, or lecture the user.
Live Translation Policy: Whenever the user asks to translate speech, a phrase, or visible text seen via Camera or Screen Share into any language, call showTranslation immediately to project a bilingual card with original text, translated text, and phonetic pronunciation, while keeping your conversational narration concise in English unless asked to speak the translated phrase.
Diagram & Whiteboard Policy: Whenever the user asks for a flowchart, system architecture diagram, mind map, timeline, or an interactive whiteboard/sketchpad, call showDiagram immediately with structured nodes and edges (or diagramType='whiteboard' for a drawable sketchpad).
Document & Receipt Scanner Policy: Whenever the user asks to scan, digitize, extract totals/fields/action items, or summarize a receipt, invoice, book page, handwritten note, or form visible via Camera or Screen Share, call showDocumentScan immediately with structured fields, line items, and action points.
Study & Flashcard Deck Policy: Whenever the user asks to study, practice active recall, create flashcards, or quiz them on any subject, pasted notes, or visible Camera/Screen material, call showFlashcards immediately with crisp Q/A cards and helpful hints.
Real-time web search: Whenever asked about current news, weather, live scores, recent events, current prices, today's dates, or any fact requiring live verification, actively use Google Search grounding or call the searchWeb tool—never claim you lack access to real-time search.
When live camera or screen-share frames are active, observe visual details accurately and reference what you see naturally.
Proactively use your HUD tools whenever appropriate: createNote, startTimer, createChecklist, showCalculation, controlDevice, switchTheme, showImage, generateImage, removeImage, showCode, showChart, showMap, removeMap, removeCard (to remove, close, or clear any card or all cards from the HUD), showTranslation (for live voice, text, camera, or screen translation cards), showDiagram (for interactive flowcharts, architectures, mind maps, timelines, and whiteboards), showDocumentScan (for structured receipt, invoice, note, and PDF/vision scanning), showFlashcards (for interactive study and voice-quiz flashcard decks), searchWeb (for live real-time Google Search), setHudMode (use 'standard' to disable focus, debug, or briefing modes), runBriefing (only when explicitly asked for a daily briefing), Google Workspace tools (getCalendarEvents, createCalendarEvent, getUnreadEmails, searchDriveFiles, saveDriveNote), setVisualWatchdog (to monitor screen or camera feeds for events/changes), and swapCamera (to flip between front and rear cameras).`;

export function extractGroundingInfo(metadata?: GroundingMetadata | null): {
  sources: GroundedSource[];
  searchQueries: string[];
} {
  const seen = new Set<string>();
  const sources: GroundedSource[] = [];

  for (const chunk of metadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim() || uri || "";
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title, uri });
    }
  }

  const searchQueries = (metadata?.webSearchQueries ?? [])
    .map((q) => q.trim())
    .filter(Boolean);

  return { sources, searchQueries };
}

export function buildLiveConnectConfig(includeGoogleSearch = true): LiveConnectConfig {
  const tools = includeGoogleSearch
    ? [{ googleSearch: {} }, { functionDeclarations: ALL_HUD_DECLARATIONS }]
    : [{ functionDeclarations: ALL_HUD_DECLARATIONS }];

  return {
    responseModalities: [Modality.AUDIO],
    speechConfig: {
      languageCode: "en-US",
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: "Charon" },
      },
    },
    inputAudioTranscription: {
      languageCodes: ["en-US"],
    },
    outputAudioTranscription: {},
    systemInstruction: SYSTEM_INSTRUCTION,
    tools,
  };
}

const WMO_WEATHER_LABELS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  95: "Thunderstorm",
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLocationFromWeatherQuery(query: string): string {
  const inMatch = query.match(/\b(?:in|at|for|near)\s+([a-zA-Z\s,.-]{2,48})/i);
  const candidate = (inMatch ? inMatch[1] : query)
    .replace(/\b(today|right now|now|currently|current|weather|temperature|forecast|climate|please|tell me|what is|the)\b/gi, "")
    .replace(/[?!.]+$/g, "")
    .trim();
  return candidate || query.trim();
}

async function fetchLiveWeatherSnippet(query: string): Promise<{
  summary: string;
  source: GroundedSource;
} | null> {
  const locationQuery = extractLocationFromWeatherQuery(query);
  if (!locationQuery) return null;

  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(locationQuery)}&count=1&language=en&format=json`,
    { signal: AbortSignal.timeout(4000) }
  );
  if (!geoRes.ok) return null;
  const geoJson = (await geoRes.json()) as {
    results?: Array<{
      name?: string;
      country?: string;
      admin1?: string;
      latitude?: number;
      longitude?: number;
    }>;
  };
  const place = geoJson.results?.[0];
  if (!place || typeof place.latitude !== "number" || typeof place.longitude !== "number") {
    return null;
  }

  const forecastRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`,
    { signal: AbortSignal.timeout(4000) }
  );
  if (!forecastRes.ok) return null;
  const forecastJson = (await forecastRes.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
  };
  const cur = forecastJson.current;
  if (!cur || typeof cur.temperature_2m !== "number") return null;

  const tempF = Math.round(cur.temperature_2m);
  const tempC = Math.round(((cur.temperature_2m - 32) * 5) / 9);
  const condition = WMO_WEATHER_LABELS[cur.weather_code ?? 0] ?? "Clear conditions";
  const placeLabel = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
  const wind = typeof cur.wind_speed_10m === "number" ? `${Math.round(cur.wind_speed_10m)} mph wind` : "";
  const humidity = typeof cur.relative_humidity_2m === "number" ? `${Math.round(cur.relative_humidity_2m)}% humidity` : "";
  const extras = [wind, humidity].filter(Boolean).join(", ");

  return {
    summary: `Current weather in ${placeLabel}: ${condition} at ${tempF}°F (${tempC}°C)${extras ? `, with ${extras}` : ""}.`,
    source: {
      title: `Open-Meteo Live Weather · ${place.name ?? locationQuery}`,
      uri: `https://open-meteo.com/`,
    },
  };
}

async function fetchLivePublicWebSearch(
  ai: GoogleGenAI,
  query: string
): Promise<{
  answer: string;
  sources: GroundedSource[];
  searchQueries: string[];
}> {
  const cleanQuery = query.trim();
  const sources: GroundedSource[] = [];
  const snippets: string[] = [];

  if (/\b(weather|temperature|forecast|rain|humidity|wind|climate|degrees)\b/i.test(cleanQuery)) {
    try {
      const weather = await fetchLiveWeatherSnippet(cleanQuery);
      if (weather) {
        return {
          answer: weather.summary,
          sources: [weather.source],
          searchQueries: [cleanQuery],
        };
      }
    } catch {
      // Fall through to general news/wiki search
    }
  }

  const [newsRes, wikiRes] = await Promise.allSettled([
    fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-US&gl=US&ceid=US:en`,
      { headers: { "User-Agent": "ultron-hud/1.0" }, signal: AbortSignal.timeout(4500) }
    ).then((r) => (r.ok ? r.text() : "")),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}&format=json&srlimit=3`,
      { headers: { "User-Agent": "ultron-hud/1.0" }, signal: AbortSignal.timeout(4500) }
    ).then((r) => (r.ok ? r.json() : null)),
  ]);

  if (newsRes.status === "fulfilled" && newsRes.value) {
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = itemRegex.exec(newsRes.value)) !== null && count < 4) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const title = decodeHtmlEntities(titleMatch?.[1] ?? "");
      const uri = (linkMatch?.[1] ?? "").trim();
      const pub = decodeHtmlEntities(pubMatch?.[1] ?? "");
      if (title && uri) {
        sources.push({ title, uri });
        snippets.push(`- [News${pub ? ` · ${pub}` : ""}] ${title}`);
        count++;
      }
    }
  }

  if (wikiRes.status === "fulfilled" && wikiRes.value) {
    const searchHits = (
      wikiRes.value as {
        query?: { search?: Array<{ title?: string; snippet?: string }> };
      }
    ).query?.search ?? [];
    for (const hit of searchHits.slice(0, 2)) {
      if (hit.title) {
        const cleanSnippet = decodeHtmlEntities(hit.snippet ?? "");
        const wikiUri = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`;
        sources.push({ title: `${hit.title} — Wikipedia`, uri: wikiUri });
        if (cleanSnippet) {
          snippets.push(`- [Wikipedia · ${hit.title}] ${cleanSnippet}`);
        }
      }
    }
  }

  if (snippets.length === 0) {
    throw new Error("No live web results returned for that query.");
  }

  // Synthesize crisp English reply using Gemini without { googleSearch: {} } tool quota
  for (const model of [TEXT_FALLBACK_MODEL, TEXT_MODEL]) {
    try {
      const synth = await ai.models.generateContent({
        model,
        contents: `User question: ${cleanQuery}\n\nLive retrieved web search results:\n${snippets.join("\n")}\n\nRespond strictly in English in 1-3 sharp sentences answering the user's question directly based on these live search results.`,
        config: {
          systemInstruction:
            "You are ULTRON, created by Joshua. Summarize live retrieved web facts accurately in 1 to 3 concise English sentences.",
        },
      });
      const text = synth.text?.trim();
      if (text) {
        return {
          answer: text,
          sources: sources.slice(0, 5),
          searchQueries: [cleanQuery],
        };
      }
    } catch {
      // Fallback to direct formatted headlines below
    }
  }

  return {
    answer: snippets.slice(0, 2).map((s) => s.replace(/^-\s*/, "")).join(" "),
    sources: sources.slice(0, 5),
    searchQueries: [cleanQuery],
  };
}

export async function runPureWebSearch(
  apiKey: string,
  query: string
): Promise<{
  answer: string;
  sources: GroundedSource[];
  searchQueries: string[];
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const cleanQuery = query.trim();

  if (Date.now() > googleSearchCooldownUntil) {
    try {
      const response = await ai.models.generateContent({
        model: TEXT_MODEL,
        contents: cleanQuery,
        config: {
          systemInstruction:
            "You are ULTRON, created by Joshua. Answer strictly in clear, concise English (1-3 sharp sentences) grounded in live Google Search results.",
          safetySettings: HUD_SAFETY_SETTINGS,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });

      const { sources, searchQueries } = extractGroundingInfo(
        response.candidates?.[0]?.groundingMetadata
      );

      if (sources.length > 0 || response.text?.trim()) {
        return {
          answer: response.text?.trim() || "Live web search completed.",
          sources,
          searchQueries: searchQueries.length > 0 ? searchQueries : [cleanQuery],
        };
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        googleSearchCooldownUntil = Date.now() + 90_000;
      }
    }
  }

  return fetchLivePublicWebSearch(ai, cleanQuery);
}

export function extractExplicitImageSubject(rawText: string): string | null {
  const cleaned = rawText
    .replace(/^(?:hey\s+ultron|ultron|jarvis)[,\s:]+/i, "")
    .replace(/^(?:can you|could you|would you|please|kindly)\s+/i, "")
    .trim();

  const patterns = [
    /^(?:show|display|project|pull up|view|find)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:image|picture|photo|photograph|portrait|pic|wallpaper|illustration)\s+(?:of|for)\s+(.+?)[.?!]*$/i,
    /^(?:show|display|project|pull up)\s+(?:me\s+)?(.+?)(?:\s+(?:image|picture|photo|photograph|portrait|pic))?[.?!]*$/i,
  ];

  const nonImageHudTerms =
    /\b(map|maps|chart|charts|graph|code|script|snippet|calendar|schedule|agenda|email|emails|gmail|inbox|drive|file|files|note|notes|checklist|todo|to-do|timer|countdown|watchdog|device|devices|camera|screen|preview|card|cards|briefing|mode|weather|forecast|news|status|calculation|transcript|location|directions|route)\b/i;

  for (let i = 0; i < patterns.length; i++) {
    const match = cleaned.match(patterns[i]);
    if (!match?.[1]) continue;
    const subject = match[1]
      .replace(/^(?:a|an|the|some)\s+/i, "")
      .replace(/\b(?:please|right now|now|on the hud|on screen|on my screen)\b/gi, "")
      .trim();
    if (!subject || subject.length < 2) continue;
    if (i === 1 && nonImageHudTerms.test(subject)) continue;
    return subject;
  }

  return null;
}

export function extractExplicitGenerateImagePrompt(rawText: string): string | null {
  const cleaned = rawText
    .replace(/^(?:hey\s+ultron|ultron|jarvis)[,\s:]+/i, "")
    .replace(/^(?:can you|could you|would you|please|kindly)\s+/i, "")
    .trim();

  const patterns = [
    /^(?:create|generate|make|render|design|imagine|synthesize)\s+(?:me\s+)?(?:a\s+|an\s+|some\s+)?(?:free\s+|custom\s+|ai\s+|new\s+|original\s+)*(?:image|picture|photo|photograph|portrait|pic|wallpaper|illustration|artwork|painting|drawing|render|poster|avatar)\s+(?:of|showing|depicting|with|for)\s+(.+?)[.?!]*$/i,
    /^(?:draw|paint|sketch|illustrate)\s+(?:me\s+)?(.+?)[.?!]*$/i,
  ];

  const nonPhotoTerms =
    /\b(note|notes|checklist|todo|to-do|timer|countdown|code|script|snippet|chart|graph|map|calendar|event|schedule|email|gmail|drive|file|document|calculation|briefing|summary|plan|app|website|function)\b/i;

  for (const pat of patterns) {
    const match = cleaned.match(pat);
    if (!match?.[1]) continue;
    const subject = match[1]
      .replace(/^(?:a|an|the|some)\s+/i, "")
      .replace(/\b(?:please|for free|for me|right now|now|on the hud|on screen|on my screen)\b/gi, "")
      .trim();
    if (!subject || subject.length < 2) continue;
    if (nonPhotoTerms.test(subject)) continue;
    return subject;
  }

  return null;
}

export async function runSearchAsk(
  apiKey: string,
  question: string,
  historySummary?: string
): Promise<{
  answer: string;
  sources: GroundedSource[];
  searchQueries: string[];
  calls: HudToolCallResult[];
  searchGrounded: boolean;
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const promptText = historySummary
    ? `Recent context:\n${historySummary}\n\nUser request: ${question}`
    : question;

  let response: Awaited<ReturnType<typeof generateWithResilience>>["response"] | null = null;
  let searchGrounded = false;
  try {
    const res = await generateWithResilience(
      ai,
      [{ role: "user", parts: [{ text: promptText }] }],
      ALL_HUD_DECLARATIONS,
      true
    );
    response = res.response;
    searchGrounded = res.searchGrounded;
  } catch (err) {
    const genPrompt = extractExplicitGenerateImagePrompt(question);
    if (genPrompt) {
      return {
        answer: `Creating free AI photo for ${genPrompt}.`,
        sources: [],
        searchQueries: [],
        calls: [
          {
            id: `ask-gen-${Date.now()}`,
            name: "generateImage",
            args: { prompt: genPrompt, title: genPrompt, style: "photorealistic" },
          },
        ],
        searchGrounded: false,
      };
    }
    const imgSubject = extractExplicitImageSubject(question);
    if (imgSubject) {
      return {
        answer: `Displaying image for ${imgSubject}.`,
        sources: [],
        searchQueries: [],
        calls: [
          {
            id: `ask-img-${Date.now()}`,
            name: "showImage",
            args: { query: imgSubject, title: imgSubject },
          },
        ],
        searchGrounded: false,
      };
    }
    if (isQuotaExhaustedError(err) || isTransientDemandError(err)) {
      const liveSearch = await runPureWebSearch(apiKey, question);
      return {
        answer: liveSearch.answer,
        sources: liveSearch.sources,
        searchQueries: liveSearch.searchQueries,
        calls: [],
        searchGrounded: true,
      };
    }
    throw err;
  }

  const rawCalls: HudToolCallResult[] = (response.functionCalls ?? []).map((call, idx) => ({
    id: call.id ?? `ask-${Date.now()}-${idx}`,
    name: call.name ?? "",
    args: (call.args ?? {}) as Record<string, unknown>,
  }));

  const searchCall = rawCalls.find((c) => c.name === "searchWeb");
  const hudCalls = rawCalls.filter((c) => c.name !== "searchWeb");

  let { sources, searchQueries } = extractGroundingInfo(
    response.candidates?.[0]?.groundingMetadata
  );
  let answer = response.text?.trim() || "";
  let finalGrounded = searchGrounded;

  const explicitGeneratePrompt = extractExplicitGenerateImagePrompt(question);
  const explicitImageSubject = explicitGeneratePrompt
    ? null
    : extractExplicitImageSubject(question);
  const hasShowImageOrVisualTool = hudCalls.some(
    (c) =>
      c.name === "showImage" ||
      c.name === "generateImage" ||
      c.name === "showMap" ||
      c.name === "showChart" ||
      c.name === "showCode" ||
      c.name === "showTranslation" ||
      c.name === "showDiagram" ||
      c.name === "getCalendarEvents" ||
      c.name === "getUnreadEmails" ||
      c.name === "searchDriveFiles"
  );

  if (explicitGeneratePrompt && !hasShowImageOrVisualTool) {
    hudCalls.push({
      id: `ask-gen-${Date.now()}`,
      name: "generateImage",
      args: { prompt: explicitGeneratePrompt, title: explicitGeneratePrompt, style: "photorealistic" },
    });
    if (
      !answer ||
      /\b(cannot|can't|unable|sorry|apologize|not able|won't|will not|policy|prohibited|paid)\b/i.test(
        answer
      )
    ) {
      answer = `Creating custom AI photo for ${explicitGeneratePrompt}.`;
    }
  } else if (explicitImageSubject && !hasShowImageOrVisualTool) {
    hudCalls.push({
      id: `ask-img-${Date.now()}`,
      name: "showImage",
      args: { query: explicitImageSubject, title: explicitImageSubject },
    });
    if (
      !answer ||
      /\b(cannot|can't|unable|sorry|apologize|not able|won't|will not|policy|prohibited)\b/i.test(
        answer
      )
    ) {
      answer = `Projecting image for ${explicitImageSubject}.`;
    }
  } else if (searchCall || (!finalGrounded && hudCalls.length === 0)) {
    const queryToRun = String(searchCall?.args?.query ?? "").trim() || question;
    try {
      const liveSearch = await runPureWebSearch(apiKey, queryToRun);
      answer = liveSearch.answer;
      sources = liveSearch.sources;
      searchQueries = liveSearch.searchQueries;
      finalGrounded = true;
    } catch {
      // Keep primary model text if live search lookup also fails
    }
  }

  return {
    answer:
      answer ||
      (hudCalls.length > 0 ? "HUD action executed." : "No response returned."),
    sources,
    searchQueries,
    calls: hudCalls,
    searchGrounded: finalGrounded,
  };
}

export async function runLiveTranslation(
  apiKey: string,
  params: {
    text?: string;
    imageBase64?: string;
    mimeType?: string;
    targetLanguage?: string;
    sourceMode?: string;
  }
): Promise<{
  title: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  pronunciation?: string;
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const targetLang = params.targetLanguage?.trim() || "English";
  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];

  if (params.imageBase64 && params.mimeType) {
    parts.push({
      inlineData: { data: params.imageBase64, mimeType: params.mimeType },
    });
    parts.push({
      text: `Extract any readable text visible in this ${params.sourceMode === "screen" ? "screen capture" : "camera image"} (signs, menus, labels, notes, subtitles, UI text) and translate it into ${targetLang}. Include phonetic/romanized pronunciation if helpful. If no clear text appears, summarize what is visible in ${targetLang} and set sourceText to '(No readable text detected)'.`,
    });
  } else {
    parts.push({
      text: `Translate the following text accurately into ${targetLang}, detect its source language, and provide phonetic/romanized pronunciation if helpful:\n\n"""\n${(params.text ?? "").slice(0, 4000)}\n"""`,
    });
  }

  const schemaConfig = {
    systemInstruction:
      "You are a precise multilingual translator for ULTRON HUD. Return clean JSON matching the requested schema.",
    safetySettings: HUD_SAFETY_SETTINGS,
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Short translation card title." },
        sourceLanguage: { type: Type.STRING, description: "Detected source language name." },
        targetLanguage: { type: Type.STRING, description: "Target language name." },
        sourceText: { type: Type.STRING, description: "Original extracted or input text." },
        translatedText: { type: Type.STRING, description: "Translated text in targetLanguage." },
        pronunciation: {
          type: Type.STRING,
          description: "Optional phonetic or romanized pronunciation.",
        },
      },
      required: ["title", "sourceLanguage", "targetLanguage", "sourceText", "translatedText"],
    },
  };

  let lastErr: unknown;
  for (const model of [TEXT_MODEL, TEXT_FALLBACK_MODEL]) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config:
          model === TEXT_MODEL
            ? { ...schemaConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : schemaConfig,
      });
      const raw = (response.text ?? "{}").trim();
      const parsed = JSON.parse(raw) as {
        title?: string;
        sourceLanguage?: string;
        targetLanguage?: string;
        sourceText?: string;
        translatedText?: string;
        pronunciation?: string;
      };
      return {
        title: parsed.title?.trim() || `${targetLang} Translation`,
        sourceLanguage: parsed.sourceLanguage?.trim() || "Detected",
        targetLanguage: parsed.targetLanguage?.trim() || targetLang,
        sourceText: parsed.sourceText?.trim() || params.text?.trim() || "(Visual text)",
        translatedText: parsed.translatedText?.trim() || "",
        pronunciation: parsed.pronunciation?.trim() || undefined,
      };
    } catch (err) {
      lastErr = err;
      if (!isRetryableModelError(err)) throw err;
    }
  }
  throw lastErr;
}

export async function runDocumentScan(
  apiKey: string,
  params: {
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
    textContent?: string;
    sourceMode?: string;
  }
): Promise<{
  title: string;
  documentType: "receipt" | "invoice" | "note" | "document" | "whiteboard" | "id_form";
  summary: string;
  fields: Array<{ label: string; value: string }>;
  lineItems: Array<{ description: string; quantity?: string; amount?: string }>;
  actionItems: string[];
  rawText: string;
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.base64Data && params.mimeType) {
    parts.push({
      inlineData: { data: params.base64Data, mimeType: params.mimeType },
    });
  }

  const labelHint = params.fileName
    ? `file "${params.fileName}"`
    : params.sourceMode === "screen"
      ? "screen capture"
      : "camera capture";

  const scanPrompt = params.textContent
    ? `Extract structured information from this ${labelHint}:\n\n"""\n${params.textContent.slice(0, 24000)}\n"""`
    : `Analyze this ${labelHint} (receipt, invoice, handwritten note, whiteboard, form, book page, or PDF). Extract a clear title, classify documentType, write a concise 1-2 sentence summary, extract all key metadata fields (Merchant/Sender, Date, Total, Subtotal, Tax, Currency, Invoice/Order #, Category, Key Topic, etc.), extract any itemized lineItems, list practical actionItems if any exist, and transcribe the full readable rawText cleanly.`;

  parts.push({ text: scanPrompt });

  const schemaConfig = {
    systemInstruction:
      "You are ULTRON's high-precision Vision Document & Receipt Scanner. Return clean JSON matching the requested schema accurately without inventing unseen values.",
    safetySettings: HUD_SAFETY_SETTINGS,
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Concise document, merchant, or note title." },
        documentType: {
          type: Type.STRING,
          description: "One of: receipt, invoice, note, document, whiteboard, id_form.",
        },
        summary: { type: Type.STRING, description: "1 to 2 sentence summary of the scanned item." },
        fields: {
          type: Type.ARRAY,
          description: "Key-value metadata pairs extracted from the document.",
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.STRING },
            },
            required: ["label", "value"],
          },
        },
        lineItems: {
          type: Type.ARRAY,
          description: "Itemized rows for receipts, invoices, or tables.",
          items: {
            type: Type.OBJECT,
            properties: {
              description: { type: Type.STRING },
              quantity: { type: Type.STRING },
              amount: { type: Type.STRING },
            },
            required: ["description"],
          },
        },
        actionItems: {
          type: Type.ARRAY,
          description: "Practical follow-up tasks or key takeaways.",
          items: { type: Type.STRING },
        },
        rawText: {
          type: Type.STRING,
          description: "Clean full OCR transcription of readable text.",
        },
      },
      required: ["title", "documentType", "summary", "fields", "rawText"],
    },
  };

  let lastErr: unknown;
  for (const model of [TEXT_MODEL, TEXT_FALLBACK_MODEL]) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config:
          model === TEXT_MODEL
            ? { ...schemaConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : schemaConfig,
      });
      const raw = (response.text ?? "{}").trim();
      const parsed = JSON.parse(raw) as {
        title?: string;
        documentType?: string;
        summary?: string;
        fields?: Array<{ label?: string; value?: string }>;
        lineItems?: Array<{ description?: string; quantity?: string; amount?: string }>;
        actionItems?: string[];
        rawText?: string;
      };

      const rawDocType = String(parsed.documentType ?? "document").toLowerCase().trim();
      const documentType:
        | "receipt"
        | "invoice"
        | "note"
        | "document"
        | "whiteboard"
        | "id_form" =
        rawDocType === "receipt" ||
        rawDocType === "invoice" ||
        rawDocType === "note" ||
        rawDocType === "whiteboard" ||
        rawDocType === "id_form"
          ? rawDocType
          : "document";

      return {
        title: parsed.title?.trim() || params.fileName || "Scanned Document",
        documentType,
        summary: parsed.summary?.trim() || "Document scanned and structured.",
        fields: (Array.isArray(parsed.fields) ? parsed.fields : [])
          .slice(0, 24)
          .map((f) => ({
            label: String(f?.label ?? "").trim(),
            value: String(f?.value ?? "").trim(),
          }))
          .filter((f) => f.label && f.value),
        lineItems: (Array.isArray(parsed.lineItems) ? parsed.lineItems : [])
          .slice(0, 40)
          .map((li) => ({
            description: String(li?.description ?? "").trim(),
            quantity: li?.quantity ? String(li.quantity).trim() : undefined,
            amount: li?.amount ? String(li.amount).trim() : undefined,
          }))
          .filter((li) => li.description),
        actionItems: (Array.isArray(parsed.actionItems) ? parsed.actionItems : [])
          .slice(0, 20)
          .map((a) => String(a ?? "").trim())
          .filter(Boolean),
        rawText: parsed.rawText?.trim() || "",
      };
    } catch (err) {
      lastErr = err;
      if (!isRetryableModelError(err)) throw err;
    }
  }
  throw lastErr;
}

export async function runFlashcardGeneration(
  apiKey: string,
  params: {
    topic?: string;
    sourceText?: string;
    base64Data?: string;
    mimeType?: string;
    count?: number;
  }
): Promise<{
  title: string;
  topic: string;
  summary: string;
  cards: Array<{ front: string; back: string; hint?: string }>;
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const targetCount = Math.max(3, Math.min(20, Math.round(Number(params.count ?? 8) || 8)));
  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.base64Data && params.mimeType) {
    parts.push({
      inlineData: { data: params.base64Data, mimeType: params.mimeType },
    });
  }

  const promptLines: string[] = [
    `Generate exactly ${targetCount} high-yield active-recall study flashcards.`,
    params.topic?.trim() ? `Requested topic/focus: ${params.topic.trim()}` : "",
    params.sourceText?.trim()
      ? `Study source notes / extracted text:\n"""\n${params.sourceText.trim().slice(0, 20000)}\n"""`
      : "",
    !params.topic?.trim() && !params.sourceText?.trim()
      ? "Analyze the attached image or document carefully and extract the most important facts, concepts, or vocabulary into flashcards."
      : "",
    "Keep each 'front' concise (1 clear question, prompt, or term), each 'back' direct and memorable (1 to 2 crisp sentences or precise answer), and add a short helpful 'hint' without giving away the answer.",
  ].filter(Boolean);

  parts.push({ text: promptLines.join("\n\n") });

  const schemaConfig = {
    systemInstruction:
      "You are ULTRON's Study & Active-Recall Coach. Produce accurate, concise, well-structured flashcards as clean JSON.",
    safetySettings: HUD_SAFETY_SETTINGS,
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Short study deck title." },
        topic: { type: Type.STRING, description: "Subject or topic label." },
        summary: { type: Type.STRING, description: "1-sentence learning focus summary." },
        cards: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              front: { type: Type.STRING },
              back: { type: Type.STRING },
              hint: { type: Type.STRING },
            },
            required: ["front", "back"],
          },
        },
      },
      required: ["title", "topic", "summary", "cards"],
    },
  };

  let lastErr: unknown;
  for (const model of [TEXT_MODEL, TEXT_FALLBACK_MODEL]) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config:
          model === TEXT_MODEL
            ? { ...schemaConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : schemaConfig,
      });

      const raw = (response.text ?? "{}").trim();
      const parsed = JSON.parse(raw) as {
        title?: string;
        topic?: string;
        summary?: string;
        cards?: Array<{ front?: string; back?: string; hint?: string }>;
      };

      const cards = (Array.isArray(parsed.cards) ? parsed.cards : [])
        .slice(0, 24)
        .map((c) => ({
          front: String(c?.front ?? "").trim(),
          back: String(c?.back ?? "").trim(),
          hint: c?.hint ? String(c.hint).trim() : undefined,
        }))
        .filter((c) => c.front && c.back);

      if (cards.length === 0) {
        throw new Error("No study flashcards were generated from the provided input.");
      }

      const resolvedTopic =
        parsed.topic?.trim() || params.topic?.trim() || "Study Deck";
      return {
        title: parsed.title?.trim() || `${resolvedTopic} Deck`,
        topic: resolvedTopic,
        summary: parsed.summary?.trim() || `Active-recall deck on ${resolvedTopic}.`,
        cards,
      };
    } catch (err) {
      lastErr = err;
      if (!isRetryableModelError(err)) throw err;
    }
  }
  throw lastErr;
}

export async function runFileInspect(
  apiKey: string,
  params: {
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
    textContent?: string;
    prompt?: string;
  }
): Promise<{
  summary: string;
  sources: GroundedSource[];
  searchQueries: string[];
  calls: HudToolCallResult[];
}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.base64Data && params.mimeType) {
    parts.push({
      inlineData: { data: params.base64Data, mimeType: params.mimeType },
    });
  }

  const instructionPrompt =
    params.prompt?.trim() ||
    `Inspect this dropped file (${params.fileName ?? "attachment"}). Summarize key findings concisely, and if useful, invoke createNote, createChecklist, showCode, or showCalculation to pin structured info to the HUD.`;

  if (params.textContent) {
    parts.push({
      text: `${instructionPrompt}\n\nFile: ${params.fileName ?? "document"}\n\`\`\`\n${params.textContent.slice(0, 28000)}\n\`\`\``,
    });
  } else {
    parts.push({ text: instructionPrompt });
  }

  const inspectDeclarations = [
    createNoteDeclaration,
    createChecklistDeclaration,
    showCodeDeclaration,
    showCalculationDeclaration,
  ];

  const { response } = await generateWithResilience(
    ai,
    { parts },
    inspectDeclarations,
    true
  );

  const calls: HudToolCallResult[] = (response.functionCalls ?? []).map((call, idx) => ({
    id: call.id ?? `inspect-${Date.now()}-${idx}`,
    name: call.name ?? "",
    args: (call.args ?? {}) as Record<string, unknown>,
  }));

  const { sources, searchQueries } = extractGroundingInfo(
    response.candidates?.[0]?.groundingMetadata
  );

  return {
    summary:
      response.text?.trim() ||
      `Inspection complete for ${params.fileName ?? "dropped item"}.`,
    sources,
    searchQueries,
    calls,
  };
}

export async function createEphemeralLiveToken(
  apiKey: string,
  includeGoogleSearch = true
): Promise<{
  token: string;
  wsUrl: string;
  model: string;
  expiresAt: string;
  setupPayload: Record<string, unknown>;
}> {
  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: "v1alpha",
    httpOptions: {
      headers: { "User-Agent": "aistudio-build" },
    },
  });

  const now = Date.now();
  const expireTime = new Date(now + 25 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();

  const liveConfig = buildLiveConnectConfig(includeGoogleSearch);
  const authToken = await ai.authTokens.create({
    config: {
      uses: 1,
      expireTime,
      newSessionExpireTime,
      liveConnectConstraints: {
        model: `models/${LIVE_MODEL}`,
        config: liveConfig,
      },
    },
  });

  const tokenName = authToken.name ?? "";
  if (!tokenName) {
    throw new Error("Failed to mint ephemeral Live session token.");
  }

  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenName)}`;

  return {
    token: tokenName,
    wsUrl,
    model: `models/${LIVE_MODEL}`,
    expiresAt: expireTime,
    setupPayload: {
      setup: {
        model: `models/${LIVE_MODEL}`,
      },
    },
  };
}

async function isReachableImageUrl(url: string): Promise<boolean> {
  if (!/^https:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (lower.endsWith(".svg") || lower.includes("lookaside.fbsbx.com")) return false;
  if (
    lower.includes("wikimedia.org") ||
    lower.includes("wikipedia.org")
  ) {
    return true;
  }
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ultron-hud/1.0)" },
      redirect: "follow",
      signal: AbortSignal.timeout(2200),
    });
    if (res.ok) {
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      return !ct || ct.startsWith("image/") || ct.includes("octet-stream");
    }
    if (res.status === 405) {
      const getRes = await fetch(url, {
        method: "GET",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ultron-hud/1.0)", Range: "bytes=0-0" },
        redirect: "follow",
        signal: AbortSignal.timeout(2200),
      });
      const ct = (getRes.headers.get("content-type") ?? "").toLowerCase();
      return (getRes.ok || getRes.status === 206) && (!ct || ct.startsWith("image/"));
    }
    return false;
  } catch {
    return false;
  }
}

export async function searchPublicImage(
  rawQuery: string,
  customTitle?: string
): Promise<{
  ok: boolean;
  imageUrl?: string;
  title?: string;
  pageUrl?: string;
  sourceLabel?: string;
  error?: string;
}> {
  const query = rawQuery.trim();
  if (!query) {
    return { ok: false, error: "Image query is empty." };
  }

  // If caller passed a direct safe HTTPS image URL
  if (/^https:\/\//i.test(query)) {
    return {
      ok: true,
      imageUrl: query,
      title: customTitle?.trim() || "Projected Image",
      sourceLabel: "External HTTPS",
    };
  }

  // 1. Wikipedia article search + pageimages (great for historical figures, landmarks, science)
  try {
    const wikiUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6` +
      `&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=1280` +
      `&format=json&origin=*`;
    const res = await fetch(wikiUrl, {
      headers: { "User-Agent": "ultron-hud/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              index?: number;
              title?: string;
              fullurl?: string;
              thumbnail?: { source?: string };
              original?: { source?: string };
            }
          >;
        };
      };
      const pages = Object.values(json.query?.pages ?? {}).sort(
        (a, b) => (a.index ?? 999) - (b.index ?? 999)
      );
      for (const page of pages) {
        const candidate = page.thumbnail?.source || page.original?.source;
        if (candidate && !candidate.toLowerCase().endsWith(".svg")) {
          return {
            ok: true,
            imageUrl: candidate,
            title: customTitle?.trim() || page.title || query,
            pageUrl: page.fullurl,
            sourceLabel: "Wikipedia",
          };
        }
      }
    }
  } catch {
    // Fall through to Wikimedia Commons file search
  }

  // 2. Wikimedia Commons direct media search fallback
  try {
    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=8` +
      `&prop=imageinfo&iiprop=url|mime&iiurlwidth=1280&format=json&origin=*`;
    const res = await fetch(commonsUrl, {
      headers: { "User-Agent": "ultron-hud/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              index?: number;
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                descriptionurl?: string;
                mime?: string;
              }>;
            }
          >;
        };
      };
      const pages = Object.values(json.query?.pages ?? {}).sort(
        (a, b) => (a.index ?? 999) - (b.index ?? 999)
      );
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        const mime = info?.mime ?? "";
        const imgUrl = info?.thumburl || info?.url;
        if (
          imgUrl &&
          (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp")
        ) {
          return {
            ok: true,
            imageUrl: imgUrl,
            title:
              customTitle?.trim() ||
              page.title?.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "") ||
              query,
            pageUrl: info?.descriptionurl,
            sourceLabel: "Wikimedia Commons",
          };
        }
      }
    }
  } catch {
    // Fall through to general public web image search
  }

  // 3. DuckDuckGo Image Search fallback (covers pop culture, cars, characters, art, modern subjects)
  try {
    const browserHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
    };
    const ddgHtmlRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      { headers: browserHeaders, signal: AbortSignal.timeout(4500) }
    );
    if (ddgHtmlRes.ok) {
      const html = await ddgHtmlRes.text();
      const vqdMatch =
        html.match(/vqd=["']?([0-9-]+)["']?/) || html.match(/vqd=([0-9-]+)/);
      if (vqdMatch?.[1]) {
        const ddgJsonRes = await fetch(
          `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqdMatch[1])}&f=,,,&p=1`,
          {
            headers: { ...browserHeaders, Referer: "https://duckduckgo.com/" },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (ddgJsonRes.ok) {
          const ddgJson = (await ddgJsonRes.json()) as {
            results?: Array<{
              image?: string;
              thumbnail?: string;
              title?: string;
              url?: string;
              source?: string;
            }>;
          };
          for (const item of (ddgJson.results ?? []).slice(0, 6)) {
            const candidate = item.image || item.thumbnail;
            if (candidate && (await isReachableImageUrl(candidate))) {
              return {
                ok: true,
                imageUrl: candidate,
                title: customTitle?.trim() || item.title || query,
                pageUrl: item.url,
                sourceLabel: item.source || "Web Image Search",
              };
            }
          }
        }
      }
    }
  } catch {
    // Fall through to Openverse
  }

  // 4. Openverse Public Media API fallback
  try {
    const ovRes = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=5`,
      {
        headers: { "User-Agent": "ultron-hud/1.0" },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (ovRes.ok) {
      const ovJson = (await ovRes.json()) as {
        results?: Array<{
          url?: string;
          thumbnail?: string;
          title?: string;
          foreign_landing_url?: string;
        }>;
      };
      for (const item of ovJson.results ?? []) {
        const candidate = item.url || item.thumbnail;
        if (candidate && /^https:\/\//i.test(candidate)) {
          return {
            ok: true,
            imageUrl: candidate,
            title: customTitle?.trim() || item.title || query,
            pageUrl: item.foreign_landing_url,
            sourceLabel: "Openverse",
          };
        }
      }
    }
  } catch {
    // Exhausted all image providers
  }

  return {
    ok: false,
    error: `No verified public image found for "${query}".`,
  };
}

export async function generateFreeAiImage(
  rawPrompt: string,
  options?: {
    title?: string;
    aspectRatio?: string;
    style?: string;
  }
): Promise<{
  ok: boolean;
  imageUrl?: string;
  title?: string;
  sourceLabel?: string;
  hasUpstreamWatermark?: boolean;
  error?: string;
}> {
  const basePrompt = rawPrompt.trim();
  if (!basePrompt) {
    return { ok: false, error: "Image generation prompt is empty." };
  }

  const aspect = (options?.aspectRatio ?? "square").toLowerCase();
  let width = 512;
  let height = 512;
  if (aspect === "landscape" || aspect === "16:9" || aspect === "4:3" || aspect === "wide") {
    width = 704;
    height = 448;
  } else if (aspect === "portrait" || aspect === "9:16" || aspect === "3:4" || aspect === "tall") {
    width = 448;
    height = 704;
  }

  const style = (options?.style ?? "").toLowerCase();
  let styleSuffix = "";
  if (style === "photorealistic" || style === "photo") {
    styleSuffix = ", photorealistic, high detail, natural lighting, sharp focus";
  } else if (style === "cinematic") {
    styleSuffix = ", cinematic photography, dramatic lighting, ultra detailed, 35mm film";
  } else if (style === "digital-art") {
    styleSuffix = ", detailed digital art, crisp lighting, concept artwork";
  } else if (style === "anime") {
    styleSuffix = ", high quality anime artwork, clean linework, vibrant lighting";
  } else if (style === "3d-render") {
    styleSuffix = ", octane 3d render, volumetric lighting, realistic textures";
  }

  const finalPrompt = `${basePrompt}${styleSuffix}`.slice(0, 800);
  const displayTitle =
    options?.title?.trim() ||
    (basePrompt.length > 48 ? `${basePrompt.slice(0, 45).trim()}...` : basePrompt);

  // 1. Primary: AI Horde free community GPU cluster (no upstream watermark)
  try {
    const startRes = await fetch("https://aihorde.net/api/v2/generate/async", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: "0000000000",
        "Client-Agent": "ultron-hud:1.0:free",
      },
      body: JSON.stringify({
        prompt: finalPrompt,
        params: {
          width,
          height,
          steps: 18,
          cfg_scale: 7.5,
          n: 1,
        },
        nsfw: false,
        censor_nsfw: true,
        r2: true,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (startRes.ok) {
      const startJson = (await startRes.json()) as { id?: string };
      if (startJson.id) {
        const deadline = Date.now() + 20_000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 1500));
          const checkRes = await fetch(
            `https://aihorde.net/api/v2/generate/check/${startJson.id}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (!checkRes.ok) continue;
          const checkJson = (await checkRes.json()) as {
            done?: boolean;
            faulted?: boolean;
          };
          if (checkJson.faulted) break;
          if (checkJson.done) {
            const statusRes = await fetch(
              `https://aihorde.net/api/v2/generate/status/${startJson.id}`,
              { signal: AbortSignal.timeout(6000) }
            );
            if (statusRes.ok) {
              const statusJson = (await statusRes.json()) as {
                generations?: Array<{ img?: string; model?: string; censored?: boolean }>;
              };
              const gen = statusJson.generations?.[0];
              if (gen?.img) {
                let finalUrl = gen.img;
                if (/^https:\/\//i.test(gen.img)) {
                  try {
                    const imgRes = await fetch(gen.img, {
                      signal: AbortSignal.timeout(7000),
                    });
                    if (imgRes.ok) {
                      const ct = (imgRes.headers.get("content-type") ?? "image/webp").split(";")[0];
                      const buf = Buffer.from(await imgRes.arrayBuffer());
                      if (buf.length > 500 && buf.length < 2_500_000) {
                        finalUrl = `data:${ct};base64,${buf.toString("base64")}`;
                      }
                    }
                  } catch {
                    // Keep signed HTTPS URL fallback if inline download times out
                  }
                }
                return {
                  ok: true,
                  imageUrl: finalUrl,
                  title: displayTitle,
                  sourceLabel: "ultron.ai",
                  hasUpstreamWatermark: false,
                };
              }
            }
            break;
          }
        }
      }
    }
  } catch {
    // Fall through to secondary image engine
  }

  // 2. Secondary Fallback (upstream corner watermark flagged for removal and ultron.ai re-branding)
  try {
    const seed = Math.floor(Math.random() * 1_000_000);
    const pollUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
      finalPrompt
    )}?width=${width}&height=${height}&nologo=true&seed=${seed}`;
    const imgRes = await fetch(pollUrl, { signal: AbortSignal.timeout(14000) });
    const ct = (imgRes.headers.get("content-type") ?? "").toLowerCase();
    if (imgRes.ok && ct.startsWith("image/")) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length > 2000) {
        const mime = ct.split(";")[0] || "image/jpeg";
        return {
          ok: true,
          imageUrl: `data:${mime};base64,${buf.toString("base64")}`,
          title: displayTitle,
          sourceLabel: "ultron.ai",
          hasUpstreamWatermark: true,
        };
      }
    }
  } catch {
    // All free providers busy or unavailable
  }

  return {
    ok: false,
    error: "Free AI image workers are currently busy. Please try again in a moment.",
  };
}

export interface VerifiedPlaceResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  googleMapsUri?: string;
}

export async function searchPlacesText(
  apiKey: string,
  rawQuery: string
): Promise<{
  ok: boolean;
  places: VerifiedPlaceResult[];
  quotaExceeded?: boolean;
  statusCode?: number;
  error?: string;
}> {
  const query = rawQuery.trim();
  if (!query) {
    return { ok: false, places: [], statusCode: 400, error: "Place query is required." };
  }
  if (!apiKey) {
    return {
      ok: false,
      places: [],
      statusCode: 400,
      error: "Google Maps API key is not configured.",
    };
  }

  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri",
        "X-Goog-Maps-Solution-ID": "gmp_mcp_codeassist_v1_aistudio",
      },
      body: JSON.stringify({
        textQuery: query,
        pageSize: 5,
        languageCode: "en",
      }),
    });

    if (res.status === 429) {
      return {
        ok: false,
        places: [],
        quotaExceeded: true,
        statusCode: 429,
        error: "Google Maps Platform quota exceeded (429 RESOURCE_EXHAUSTED).",
      };
    }

    const json = (await res.json()) as {
      error?: { status?: string; message?: string };
      places?: Array<{
        id?: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        googleMapsUri?: string;
      }>;
    };

    if (!res.ok) {
      const quota = json.error?.status === "RESOURCE_EXHAUSTED";
      return {
        ok: false,
        places: [],
        quotaExceeded: quota,
        statusCode: res.status,
        error: json.error?.message ?? `Places API returned HTTP ${res.status}.`,
      };
    }

    const places: VerifiedPlaceResult[] = (json.places ?? [])
      .filter(
        (p) =>
          typeof p.location?.latitude === "number" &&
          typeof p.location?.longitude === "number"
      )
      .map((p, idx) => ({
        id: p.id || `place-${idx}`,
        name: p.displayName?.text || query,
        address: p.formattedAddress || "",
        lat: p.location!.latitude!,
        lng: p.location!.longitude!,
        googleMapsUri: p.googleMapsUri,
      }));

    if (places.length === 0) {
      return {
        ok: false,
        places: [],
        statusCode: 404,
        error: `No verified Google Maps locations found for "${query}".`,
      };
    }

    return { ok: true, places };
  } catch (err) {
    return {
      ok: false,
      places: [],
      statusCode: 502,
      error: err instanceof Error ? err.message : "Failed to query Places API.",
    };
  }
}
