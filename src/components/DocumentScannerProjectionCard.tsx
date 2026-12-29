import { useState } from "react";
import {
  Check,
  CheckSquare,
  CloudUpload,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Pencil,
  Plus,
  ScanText,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import type {
  DocumentField,
  DocumentLineItem,
  DocumentScanCardData,
  ThemePalette,
} from "../types/assistant";

interface DocumentScannerProjectionCardProps {
  card: DocumentScanCardData;
  palette: ThemePalette;
  onDismiss: (id: string) => void;
  onUpdateDocument: (
    cardId: string,
    patch: Partial<
      Pick<DocumentScanCardData, "title" | "summary" | "fields" | "lineItems" | "actionItems">
    >
  ) => void;
  onExportChecklist: (card: DocumentScanCardData) => void;
  onExportNote: (card: DocumentScanCardData) => void;
  onSaveToDrive: (card: DocumentScanCardData) => void;
  onExportStudyDeck?: (card: DocumentScanCardData) => void;
}

const DOC_TYPE_LABELS: Record<DocumentScanCardData["documentType"], string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  note: "Handwritten Note",
  document: "Document",
  whiteboard: "Whiteboard",
  id_form: "Form",
};

const SOURCE_LABELS: Record<DocumentScanCardData["sourceMode"], string> = {
  camera: "Camera",
  screen: "Screen",
  upload: "Upload",
};

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, " ");
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerFileDownload(fileName: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DocumentScannerProjectionCard({
  card,
  palette,
  onDismiss,
  onUpdateDocument,
  onExportChecklist,
  onExportNote,
  onSaveToDrive,
  onExportStudyDeck,
}: DocumentScannerProjectionCardProps) {
  const [activeTab, setActiveTab] = useState<"structured" | "raw" | "preview">("structured");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldValue, setNewFieldValue] = useState("");

  const fields = card.fields ?? [];
  const lineItems = card.lineItems ?? [];
  const actionItems = card.actionItems ?? [];

  const slugTitle = (card.title || "ultron-scan")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "ultron-scan";

  const handleCopySummary = async () => {
    const lines: string[] = [
      card.title,
      `${DOC_TYPE_LABELS[card.documentType]} · ${SOURCE_LABELS[card.sourceMode]}`,
      "",
      card.summary,
    ];
    if (fields.length > 0) {
      lines.push("", "Key Fields:");
      fields.forEach((f) => lines.push(`- ${f.label}: ${f.value}`));
    }
    if (lineItems.length > 0) {
      lines.push("", "Line Items:");
      lineItems.forEach((li) => {
        const qty = li.quantity ? ` (${li.quantity})` : "";
        const amt = li.amount ? ` — ${li.amount}` : "";
        lines.push(`- ${li.description}${qty}${amt}`);
      });
    }
    if (actionItems.length > 0) {
      lines.push("", "Action Items:");
      actionItems.forEach((a) => lines.push(`- [ ] ${a}`));
    }
    if (activeTab === "raw" && card.rawText) {
      lines.splice(0, lines.length, card.rawText);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denial
    }
  };

  const handleDownloadCsv = () => {
    const rows: string[][] = [["Section", "Label / Description", "Quantity", "Value / Amount"]];
    fields.forEach((f) => {
      rows.push(["Field", f.label, "", f.value]);
    });
    lineItems.forEach((li) => {
      rows.push(["Item", li.description, li.quantity ?? "", li.amount ?? ""]);
    });
    actionItems.forEach((a) => {
      rows.push(["Action", a, "", "Pending"]);
    });
    const csv = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n");
    triggerFileDownload(`${slugTitle}.csv`, csv, "text/csv;charset=utf-8");
  };

  const handleDownloadJson = () => {
    const payload = {
      title: card.title,
      documentType: card.documentType,
      sourceMode: card.sourceMode,
      fileName: card.fileName,
      summary: card.summary,
      fields,
      lineItems,
      actionItems,
      rawText: card.rawText ?? "",
      scannedAt: new Date(card.createdAt).toISOString(),
    };
    triggerFileDownload(
      `${slugTitle}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8"
    );
  };

  const updateField = (index: number, patch: Partial<DocumentField>) => {
    const next = fields.map((f, idx) => (idx === index ? { ...f, ...patch } : f));
    onUpdateDocument(card.id, { fields: next });
  };

  const removeField = (index: number) => {
    onUpdateDocument(card.id, { fields: fields.filter((_, idx) => idx !== index) });
  };

  const handleAddField = () => {
    if (!newFieldLabel.trim() || !newFieldValue.trim()) return;
    onUpdateDocument(card.id, {
      fields: [
        ...fields,
        { label: newFieldLabel.trim(), value: newFieldValue.trim() },
      ],
    });
    setNewFieldLabel("");
    setNewFieldValue("");
  };

  const updateLineItem = (index: number, patch: Partial<DocumentLineItem>) => {
    const next = lineItems.map((li, idx) => (idx === index ? { ...li, ...patch } : li));
    onUpdateDocument(card.id, { lineItems: next });
  };

  const metadataParts = [
    DOC_TYPE_LABELS[card.documentType],
    SOURCE_LABELS[card.sourceMode],
    `${fields.length} ${fields.length === 1 ? "field" : "fields"}`,
  ];
  if (lineItems.length > 0) {
    metadataParts.push(`${lineItems.length} ${lineItems.length === 1 ? "item" : "items"}`);
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <ScanText className="w-4 h-4 shrink-0 mt-0.5" style={{ color: palette.accentHex }} />
          <div className="min-w-0 flex-1">
            {editing ? (
              <input
                type="text"
                value={card.title}
                onChange={(e) => onUpdateDocument(card.id, { title: e.target.value })}
                aria-label="Document title"
                className="w-full rounded-md bg-black/45 border border-white/20 px-2 py-0.5 text-sm font-display font-semibold text-white focus:outline-none focus:border-white/40"
              />
            ) : (
              <h3 className="font-display text-sm font-semibold text-white truncate">
                {card.title}
              </h3>
            )}
            <p className="text-[11px] font-mono-hud text-slate-400 mt-0.5 truncate">
              {metadataParts.join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setEditing((prev) => !prev)}
            title={editing ? "Done editing fields" : "Edit extracted fields"}
            aria-label={editing ? "Done editing fields" : "Edit extracted fields"}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              editing
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white hover:bg-white/10"
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            title={activeTab === "raw" ? "Copy extracted text" : "Copy structured summary"}
            aria-label="Copy document text"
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
            aria-label="Dismiss scanned document"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* View Switcher */}
      <div
        role="tablist"
        aria-label="Document view modes"
        className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "structured"}
          onClick={() => setActiveTab("structured")}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "structured"
              ? `${palette.bgSoftClass} ${palette.textClass}`
              : "text-slate-400 hover:text-white"
          }`}
        >
          Structured
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "raw"}
          onClick={() => setActiveTab("raw")}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "raw"
              ? `${palette.bgSoftClass} ${palette.textClass}`
              : "text-slate-400 hover:text-white"
          }`}
        >
          Raw OCR
        </button>
        {card.imagePreviewUrl && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "preview"}
            onClick={() => setActiveTab("preview")}
            className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "preview"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            Source
          </button>
        )}
      </div>

      {/* Content */}
      {activeTab === "structured" && (
        <div className="space-y-3">
          {card.summary && (
            <p className="text-xs text-slate-200 leading-relaxed">{card.summary}</p>
          )}

          {(fields.length > 0 || editing) && (
            <div className="border-t border-white/10 pt-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
                {fields.map((field, idx) => (
                  <div
                    key={`${field.label}-${idx}`}
                    className="border-b border-white/10 pb-1.5 min-w-0"
                  >
                    {editing ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            aria-label={`Field label ${idx + 1}`}
                            className="w-full bg-black/40 border border-white/15 rounded px-1.5 py-0.5 text-[10px] font-mono-hud text-slate-300 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeField(idx)}
                            aria-label={`Remove ${field.label}`}
                            className="p-0.5 text-slate-500 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={field.value}
                          onChange={(e) => updateField(idx, { value: e.target.value })}
                          aria-label={`Field value ${idx + 1}`}
                          className="w-full bg-black/40 border border-white/15 rounded px-1.5 py-0.5 text-xs text-white font-mono-hud tabular-nums focus:outline-none"
                        />
                      </div>
                    ) : (
                      <>
                        <p className="text-[10px] font-mono-hud text-slate-400 truncate">
                          {field.label}
                        </p>
                        <p className="text-xs font-medium text-white font-mono-hud tabular-nums break-words">
                          {field.value}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>

              {editing && (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newFieldLabel}
                    onChange={(e) => setNewFieldLabel(e.target.value)}
                    placeholder="Field label"
                    className="w-24 rounded bg-black/45 border border-white/15 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newFieldValue}
                    onChange={(e) => setNewFieldValue(e.target.value)}
                    placeholder="Value"
                    className="flex-1 min-w-0 rounded bg-black/45 border border-white/15 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddField}
                    aria-label="Add extracted field"
                    className="h-7 px-2 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {lineItems.length > 0 && (
            <div className="border-t border-white/10 pt-2.5">
              <p className="text-[10px] font-mono-hud text-slate-400 mb-1.5">
                Line Items
              </p>
              <div className="max-h-40 overflow-y-auto hud-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] font-mono-hud text-slate-400">
                      <th className="py-1 pr-2 font-medium">Item</th>
                      <th className="py-1 px-2 text-right font-medium">Qty</th>
                      <th className="py-1 pl-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((item, idx) => (
                      <tr
                        key={`${item.description}-${idx}`}
                        className="border-b border-white/5 text-xs text-slate-200 hover:bg-white/[0.03]"
                      >
                        <td className="py-1.5 pr-2 break-words">
                          {editing ? (
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                updateLineItem(idx, { description: e.target.value })
                              }
                              className="w-full bg-black/40 border border-white/15 rounded px-1.5 py-0.5 text-xs text-white focus:outline-none"
                            />
                          ) : (
                            item.description
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-hud tabular-nums text-slate-400 whitespace-nowrap">
                          {editing ? (
                            <input
                              type="text"
                              value={item.quantity ?? ""}
                              onChange={(e) =>
                                updateLineItem(idx, { quantity: e.target.value })
                              }
                              className="w-12 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right text-xs text-white focus:outline-none"
                            />
                          ) : (
                            item.quantity || "—"
                          )}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-mono-hud tabular-nums text-white whitespace-nowrap">
                          {editing ? (
                            <input
                              type="text"
                              value={item.amount ?? ""}
                              onChange={(e) =>
                                updateLineItem(idx, { amount: e.target.value })
                              }
                              className="w-16 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right text-xs text-white focus:outline-none"
                            />
                          ) : (
                            item.amount || "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {actionItems.length > 0 && (
            <div className="border-t border-white/10 pt-2.5">
              <p className="text-[10px] font-mono-hud text-slate-400 mb-1.5">
                Extracted Takeaways &amp; Actions
              </p>
              <ul className="space-y-1 text-xs text-slate-200">
                {actionItems.map((item, idx) => (
                  <li key={`${item}-${idx}`} className="flex items-start gap-2">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: palette.accentHex }}
                    />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {activeTab === "raw" && (
        <div className="rounded-lg bg-black/45 border border-white/10 p-2.5 max-h-56 overflow-y-auto hud-scrollbar">
          {card.rawText ? (
            <pre className="text-[11px] font-mono-hud text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
              {card.rawText}
            </pre>
          ) : (
            <p className="text-xs text-slate-400">
              No raw OCR transcription returned for this capture.
            </p>
          )}
        </div>
      )}

      {activeTab === "preview" && card.imagePreviewUrl && (
        <div className="rounded-lg overflow-hidden border border-white/10 bg-black/50">
          <img
            src={card.imagePreviewUrl}
            alt={card.fileName ?? card.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-52 object-contain"
          />
        </div>
      )}

      {/* Export Bar */}
      <div className="border-t border-white/10 pt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onExportChecklist(card)}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <CheckSquare className="w-3 h-3" style={{ color: palette.accentHex }} />
          <span>Checklist</span>
        </button>

        <button
          type="button"
          onClick={() => onExportNote(card)}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <StickyNote className="w-3 h-3" style={{ color: palette.accentHex }} />
          <span>Note</span>
        </button>

        <button
          type="button"
          onClick={() => onSaveToDrive(card)}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <CloudUpload className="w-3 h-3" style={{ color: palette.accentHex }} />
          <span>Drive</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <FileSpreadsheet className="w-3 h-3 text-slate-300" />
          <span>CSV</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadJson}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          {card.documentType === "document" ? (
            <FileText className="w-3 h-3 text-slate-300" />
          ) : (
            <Download className="w-3 h-3 text-slate-300" />
          )}
          <span>JSON</span>
        </button>

        {onExportStudyDeck && (
          <button
            type="button"
            onClick={() => onExportStudyDeck(card)}
            className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <GraduationCap className="w-3 h-3" style={{ color: palette.accentHex }} />
            <span>Study Deck</span>
          </button>
        )}
      </div>
    </div>
  );
}
