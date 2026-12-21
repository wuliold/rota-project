/** 服务端代理：真正发出外接 API 请求，绕开浏览器跨域限制。 */

export type ProxyRequest = {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  resultPath?: string;
};

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const BLOCKED_HEADERS = new Set([
  "host",
  "content-length",
  "connection",
  "cookie",
  "set-cookie",
  "origin",
  "referer",
]);

function getByPath(value: unknown, path: string): unknown {
  if (!path) return value;
  let current: unknown = value;
  for (const key of path.split(".")) {
    const part = key.trim();
    if (!part) continue;
    if (current && typeof current === "object") {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

function toMessage(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => toMessage(item))
      .filter(Boolean)
      .join("\n");
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return "";
}

export async function callExternalApi(input: ProxyRequest): Promise<{ ok: boolean; text?: string; error?: string }> {
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return { ok: false, error: "接口地址不对" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "只支持 http/https 接口" };
  }
  const method = String(input.method || "GET").toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return { ok: false, error: "不支持这个请求方式" };
  }

  const headers: Record<string, string> = { Accept: "application/json, text/plain, */*" };
  if (input.headers && typeof input.headers === "object") {
    for (const [key, value] of Object.entries(input.headers)) {
      const name = key.trim();
      if (!name || BLOCKED_HEADERS.has(name.toLowerCase())) continue;
      headers[name] = String(value).slice(0, 1000);
    }
  }

  const init: RequestInit = { method, headers, redirect: "follow" };
  if (method !== "GET" && method !== "DELETE") {
    const body = typeof input.body === "string" && input.body.trim() ? input.body : "{}";
    init.body = body;
    if (!Object.keys(headers).some((key) => key.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/json; charset=utf-8";
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try {
      response = await fetch(url.toString(), { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    const raw = await response.text();
    if (raw.length > 200_000) {
      return { ok: false, error: "接口返回太长，显示不下" };
    }
    if (!response.ok) {
      const brief = raw.replace(/\s+/g, " ").slice(0, 120);
      return { ok: false, error: `接口返回 ${response.status}${brief ? `：${brief}` : ""}` };
    }

    let payload: unknown = raw;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("json")) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = raw;
      }
    }

    const picked = input.resultPath ? getByPath(payload, input.resultPath) : payload;
    const text = toMessage(picked).trim().slice(0, 1000);
    if (!text) {
      return { ok: false, error: "接口返回是空的" };
    }
    return { ok: true, text };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("abort")) return { ok: false, error: "接口超时了" };
    return { ok: false, error: "接口没连上，检查一下地址" };
  }
}
