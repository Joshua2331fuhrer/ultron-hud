export interface ProcessedDroppedFile {
  kind: "image" | "text" | "pdf";
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  previewDataUrl?: string;
  textContent?: string;
}

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "java",
  "c",
  "cpp",
  "h",
  "rs",
  "go",
  "css",
  "scss",
  "html",
  "xml",
  "svg",
  "yaml",
  "yml",
  "toml",
  "csv",
  "log",
  "sql",
  "sh",
  "bash",
  "env",
]);

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function compressImageFile(file: File): Promise<{
  base64Data: string;
  previewDataUrl: string;
  mimeType: string;
}> {
  const dataUrl = await readAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Invalid image file: ${file.name}`));
    el.src = dataUrl;
  });

  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const fallbackBase64 = dataUrl.split(",")[1] ?? "";
    return {
      base64Data: fallbackBase64,
      previewDataUrl: dataUrl,
      mimeType: file.type || "image/jpeg",
    };
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const outMime = "image/jpeg";
  const outUrl = canvas.toDataURL(outMime, 0.84);
  return {
    base64Data: outUrl.split(",")[1] ?? "",
    previewDataUrl: outUrl,
    mimeType: outMime,
  };
}

export async function processDroppedFile(
  file: File
): Promise<ProcessedDroppedFile> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (file.type.startsWith("image/")) {
    const { base64Data, previewDataUrl, mimeType } = await compressImageFile(file);
    return {
      kind: "image",
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      base64Data,
      previewDataUrl,
    };
  }

  if (file.type === "application/pdf" || ext === "pdf") {
    if (file.size > 8 * 1024 * 1024) {
      throw new Error("PDF exceeds 8 MB limit.");
    }
    const dataUrl = await readAsDataUrl(file);
    return {
      kind: "pdf",
      fileName: file.name,
      mimeType: "application/pdf",
      sizeBytes: file.size,
      base64Data: dataUrl.split(",")[1] ?? "",
    };
  }

  if (
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    const textContent = await file.text();
    return {
      kind: "text",
      fileName: file.name,
      mimeType: file.type || "text/plain",
      sizeBytes: file.size,
      textContent,
    };
  }

  throw new Error(
    `Unsupported file type (${file.name}). Drop images, code, text, or PDF files.`
  );
}
