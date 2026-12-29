const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").trim();

export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, "");

/**
 * Resolves a backend API path (e.g. "/api/health") against VITE_API_BASE_URL
 * when configured for split hosting (e.g. Firebase Hosting frontend + external Node backend).
 */
export function apiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

/**
 * Resolves a backend WebSocket path (e.g. "/api/live") using VITE_API_BASE_URL
 * when configured, otherwise falling back to the current page host.
 */
export function apiWsUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (API_BASE_URL) {
    try {
      const parsed = new URL(API_BASE_URL);
      const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
      const basePath = parsed.pathname.replace(/\/+$/, "");
      return `${wsProtocol}//${parsed.host}${basePath}${normalized}`;
    } catch {
      // Fall through to current host if VITE_API_BASE_URL is invalid
    }
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.host}${normalized}`;
}

/**
 * Parses a JSON response safely, returning a clear error message if the host
 * returned HTML (for example when static hosting lacks a connected backend).
 */
export async function parseJsonResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const snippet = (await res.text()).trim().slice(0, 120);
    if (snippet.startsWith("<")) {
      throw new Error(
        "Backend API returned HTML instead of JSON. Connect your backend URL via VITE_API_BASE_URL or deploy Cloud Functions."
      );
    }
    throw new Error(
      `Backend API returned an unexpected response (HTTP ${res.status}).`
    );
  }
  return (await res.json()) as T;
}
