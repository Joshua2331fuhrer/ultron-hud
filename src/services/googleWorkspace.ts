import type {
  CalendarEventItem,
  DriveFileItem,
  GmailMessageItem,
} from "../types/assistant";

export class WorkspaceAuthError extends Error {
  constructor(message = "Google Workspace authorization required. Click Sign in with Google to grant Calendar, Gmail, and Drive access.") {
    super(message);
    this.name = "WorkspaceAuthError";
  }
}

async function workspaceFetch<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  if (!token) {
    throw new WorkspaceAuthError();
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError(
      "Google Workspace access token expired or missing permissions. Reconnect your Google account to refresh access."
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Workspace API returned HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  return (await res.json()) as T;
}

export async function fetchUpcomingCalendarEvents(
  token: string,
  daysAhead = 7,
  searchQuery?: string
): Promise<CalendarEventItem[]> {
  const now = new Date();
  const future = new Date(now.getTime() + Math.max(1, Math.min(30, daysAhead)) * 86_400_000);
  const params = new URLSearchParams({
    timeMin: now.toISOString(),
    timeMax: future.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "10",
  });
  if (searchQuery?.trim()) {
    params.set("q", searchQuery.trim());
  }

  const json = await workspaceFetch<{
    items?: Array<{
      id?: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    token
  );

  return (json.items ?? []).map((ev, idx) => ({
    id: ev.id || `cal-${idx}`,
    summary: ev.summary?.trim() || "(Untitled Event)",
    start: ev.start?.dateTime || ev.start?.date || "",
    end: ev.end?.dateTime || ev.end?.date || "",
    location: ev.location?.trim() || undefined,
    htmlLink: ev.htmlLink,
  }));
}

export async function createCalendarEvent(
  token: string,
  payload: {
    summary: string;
    startIso: string;
    endIso: string;
    location?: string;
    description?: string;
  }
): Promise<CalendarEventItem> {
  const isAllDay = /^\d{4}-\d{2}-\d{2}$/.test(payload.startIso.trim());
  const body = isAllDay
    ? {
        summary: payload.summary.trim(),
        location: payload.location?.trim() || undefined,
        description: payload.description?.trim() || undefined,
        start: { date: payload.startIso.trim() },
        end: { date: payload.endIso.trim() || payload.startIso.trim() },
      }
    : {
        summary: payload.summary.trim(),
        location: payload.location?.trim() || undefined,
        description: payload.description?.trim() || undefined,
        start: { dateTime: new Date(payload.startIso).toISOString() },
        end: { dateTime: new Date(payload.endIso).toISOString() },
      };

  const created = await workspaceFetch<{
    id?: string;
    summary?: string;
    location?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  }>(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    token,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );

  return {
    id: created.id || `cal-${Date.now()}`,
    summary: created.summary || payload.summary,
    start: created.start?.dateTime || created.start?.date || payload.startIso,
    end: created.end?.dateTime || created.end?.date || payload.endIso,
    location: created.location,
    htmlLink: created.htmlLink,
  };
}

export async function fetchUnreadPriorityEmails(
  token: string,
  query = "is:unread",
  maxResults = 6
): Promise<GmailMessageItem[]> {
  const params = new URLSearchParams({
    q: query.trim() || "is:unread",
    maxResults: String(Math.max(1, Math.min(10, maxResults))),
  });

  const list = await workspaceFetch<{
    messages?: Array<{ id?: string }>;
  }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    token
  );

  const ids = (list.messages ?? [])
    .map((m) => m.id)
    .filter((id): id is string => Boolean(id))
    .slice(0, 6);

  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (id) => {
      const msg = await workspaceFetch<{
        id?: string;
        snippet?: string;
        payload?: {
          headers?: Array<{ name?: string; value?: string }>;
        };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token
      );
      const headers = msg.payload?.headers ?? [];
      const findHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";
      return {
        id: msg.id || id,
        subject: findHeader("Subject") || "(No Subject)",
        from: findHeader("From") || "Unknown Sender",
        date: findHeader("Date") || "",
        snippet: (msg.snippet || "").trim(),
      };
    })
  );

  return details;
}

export async function searchDriveFiles(
  token: string,
  queryText?: string,
  maxResults = 8
): Promise<DriveFileItem[]> {
  const cleaned = (queryText ?? "").trim().replace(/['\\]/g, "");
  const q = cleaned
    ? `trashed = false and name contains '${cleaned}'`
    : "trashed = false";
  const params = new URLSearchParams({
    q,
    pageSize: String(Math.max(1, Math.min(12, maxResults))),
    orderBy: "modifiedTime desc",
    fields: "files(id,name,mimeType,modifiedTime,webViewLink)",
  });

  const json = await workspaceFetch<{
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, token);

  return (json.files ?? []).map((f, idx) => ({
    id: f.id || `drive-${idx}`,
    name: f.name || "Untitled File",
    mimeType: f.mimeType || "application/octet-stream",
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
  }));
}

export async function createDriveNoteFile(
  token: string,
  payload: { title: string; content: string }
): Promise<DriveFileItem> {
  const safeTitle = (payload.title.trim() || "ULTRON Note").replace(/[^\w\s.-]/g, "");
  const fileName = safeTitle.endsWith(".md") || safeTitle.endsWith(".txt")
    ? safeTitle
    : `${safeTitle}.md`;

  const metadata = {
    name: fileName,
    mimeType: "text/markdown",
  };
  const boundary = `ultron_boundary_${Date.now()}`;
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: text/markdown; charset=UTF-8\r\n\r\n` +
    `${payload.content}\r\n` +
    `--${boundary}--`;

  const created = await workspaceFetch<{
    id?: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
  }>(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink",
    token,
    {
      method: "POST",
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  return {
    id: created.id || `drive-${Date.now()}`,
    name: created.name || fileName,
    mimeType: created.mimeType || "text/markdown",
    webViewLink: created.webViewLink,
  };
}
