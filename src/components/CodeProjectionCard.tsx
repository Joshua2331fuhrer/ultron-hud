import { useMemo, useState } from "react";
import { Check, Code2, Copy, X } from "lucide-react";
import type { CodeCardData, ThemePalette } from "../types/assistant";

interface CodeProjectionCardProps {
  card: CodeCardData;
  palette: ThemePalette;
  onDismiss: (id: string) => void;
}

interface HighlightToken {
  text: string;
  kind: "comment" | "string" | "keyword" | "number" | "plain";
}

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "async", "await", "import", "from",
  "export", "default", "if", "else", "for", "while", "switch", "case", "break",
  "try", "catch", "throw", "new", "class", "extends", "interface", "type", "enum",
  "def", "in", "as", "with", "yield", "True", "False", "None", "true", "false",
  "null", "undefined", "SELECT", "FROM", "WHERE", "INSERT", "UPDATE", "DELETE",
  "JOIN", "ON", "GROUP", "BY", "ORDER", "LIMIT",
]);

function tokenizeLine(line: string): HighlightToken[] {
  const tokens: HighlightToken[] = [];
  const pattern = /(\/\/.*$|#.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let lastIndex = 0;

  for (const match of line.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, idx), kind: "plain" });
    }
    const word = match[0];
    if (word.startsWith("//") || word.startsWith("#")) {
      tokens.push({ text: word, kind: "comment" });
    } else if (word.startsWith('"') || word.startsWith("'") || word.startsWith("`")) {
      tokens.push({ text: word, kind: "string" });
    } else if (/^\d/.test(word)) {
      tokens.push({ text: word, kind: "number" });
    } else if (KEYWORDS.has(word)) {
      tokens.push({ text: word, kind: "keyword" });
    } else {
      tokens.push({ text: word, kind: "plain" });
    }
    lastIndex = idx + word.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), kind: "plain" });
  }
  if (tokens.length === 0) {
    tokens.push({ text: " ", kind: "plain" });
  }
  return tokens;
}

const TOKEN_CLASSES: Record<HighlightToken["kind"], string> = {
  comment: "text-slate-500 italic",
  string: "text-emerald-300",
  keyword: "text-cyan-300 font-medium",
  number: "text-amber-300",
  plain: "text-slate-200",
};

export function CodeProjectionCard({
  card,
  palette,
  onDismiss,
}: CodeProjectionCardProps) {
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => card.code.split("\n"), [card.code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(card.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
          <h3 className="font-display text-sm font-semibold text-white truncate">
            {card.title}
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-mono-hud uppercase border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
          >
            {card.language || "code"}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy code"
            title="Copy code"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.id)}
            aria-label="Dismiss code card"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-white/10 bg-black/65 overflow-x-auto max-h-64 hud-scrollbar">
        <pre className="p-3 text-[11px] leading-relaxed font-mono-hud m-0">
          <code>
            {lines.map((line, i) => (
              <div key={i} className="flex gap-3">
                <span className="select-none text-slate-600 w-5 text-right shrink-0">
                  {i + 1}
                </span>
                <span className="whitespace-pre">
                  {tokenizeLine(line).map((tok, j) => (
                    <span key={j} className={TOKEN_CLASSES[tok.kind]}>
                      {tok.text}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>

      {card.explanation && (
        <p className="mt-2 text-xs text-slate-300 leading-relaxed">
          {card.explanation}
        </p>
      )}
    </div>
  );
}
