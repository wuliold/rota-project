import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * 外接 API：用户自定义任意 HTTP 接口，通过服务端代理调用（绕过跨域），
 * 在群里用 /接口名 参数 触发，把返回内容发到群里。
 */
export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type CustomApi = {
  id: string;
  /** 触发名，不含斜杠，如「翻译」「天气」 */
  name: string;
  /** 一句话说明 */
  desc: string;
  method: ApiMethod;
  /** 完整 URL，支持 {input} 占位（URL 编码后替换）与 {arg1} {arg2} */
  url: string;
  /** 请求头，一行一个「Key: Value」，支持 {input} 占位 */
  headers: string;
  /** 请求体模板（POST/PUT/PATCH），支持 {input} 占位；留空则发 {} */
  body: string;
  /** 从返回 JSON 里取哪个字段当消息内容，支持 a.b.c；留空则取全文 */
  resultPath: string;
  /** 是否启用 */
  enabled: boolean;
};

export const MAX_APIS = 20;

export const EXAMPLE_API: CustomApi = {
  id: "",
  name: "",
  desc: "",
  method: "GET",
  url: "",
  headers: "",
  body: "",
  resultPath: "",
  enabled: true,
};

export function newApiId(): string {
  return `api_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** 把用户填的模板里的 {input} / {arg1} 替换成实际值 */
export function renderTemplate(template: string, input: string, args: string[]): string {
  let out = template;
  out = out.replaceAll("{input}", input);
  out = out.replaceAll("{query}", input);
  args.forEach((value, index) => {
    out = out.replaceAll(`{arg${index + 1}}`, value);
  });
  return out;
}

function cleanApi(raw: unknown): CustomApi | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<CustomApi> & Record<string, unknown>;
  const name = typeof item.name === "string" ? item.name.trim().replace(/^\/+/, "").slice(0, 16) : "";
  const url = typeof item.url === "string" ? item.url.trim().slice(0, 1000) : "";
  if (!name || !url) return null;
  const method = typeof item.method === "string" && ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(item.method)
    ? (item.method as ApiMethod)
    : "GET";
  return {
    id: typeof item.id === "string" && item.id ? item.id : newApiId(),
    name,
    desc: typeof item.desc === "string" ? item.desc.trim().slice(0, 60) : "",
    method,
    url,
    headers: typeof item.headers === "string" ? item.headers.slice(0, 2000) : "",
    body: typeof item.body === "string" ? item.body.slice(0, 4000) : "",
    resultPath: typeof item.resultPath === "string" ? item.resultPath.trim().slice(0, 80) : "",
    enabled: item.enabled !== false,
  };
}

function cleanApis(raw: unknown): CustomApi[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomApi[] = [];
  for (const value of raw) {
    const api = cleanApi(value);
    if (!api || seen.has(api.name.toLowerCase())) continue;
    seen.add(api.name.toLowerCase());
    out.push(api);
    if (out.length >= MAX_APIS) break;
  }
  return out;
}

type Persisted = { apis: CustomApi[] };
type ApiState = Persisted & {
  addApi: (input: Omit<CustomApi, "id">) => void;
  updateApi: (id: string, patch: Partial<Omit<CustomApi, "id">>) => void;
  removeApi: (id: string) => void;
  toggleApi: (id: string) => void;
  setApis: (apis: CustomApi[]) => void;
};

export const useCustomApis = create<ApiState>()(
  persist(
    (set) => ({
      apis: [],
      addApi: (input) =>
        set((state) => {
          if (state.apis.length >= MAX_APIS) return state;
          if (state.apis.some((api) => api.name.toLowerCase() === input.name.trim().toLowerCase())) return state;
          const api = cleanApi({ ...input, id: newApiId() });
          if (!api) return state;
          return { apis: [...state.apis, api] };
        }),
      updateApi: (id, patch) =>
        set((state) => ({
          apis: state.apis.map((api) => {
            if (api.id !== id) return api;
            const merged = cleanApi({ ...api, ...patch, id });
            return merged ?? api;
          }),
        })),
      removeApi: (id) => set((state) => ({ apis: state.apis.filter((api) => api.id !== id) })),
      toggleApi: (id) =>
        set((state) => ({
          apis: state.apis.map((api) => (api.id === id ? { ...api, enabled: !api.enabled } : api)),
        })),
      setApis: (apis) => set({ apis: cleanApis(apis) }),
    }),
    {
      name: "rota-custom-apis",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ apis: state.apis }),
      merge: (persisted, current) => {
        const data = persisted as Partial<Persisted> | undefined;
        return { ...current, apis: cleanApis(data?.apis) };
      },
    },
  ),
);

/** 从用户消息里解析 /接口名 参数，返回命中的接口和参数 */
export function matchApiCommand(text: string, apis: CustomApi[]): { api: CustomApi; input: string; args: string[] } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;
  const firstBreak = trimmed.search(/\s/);
  const command = (firstBreak === -1 ? trimmed : trimmed.slice(0, firstBreak)).slice(1).toLowerCase();
  if (!command) return null;
  const api = apis.find((item) => item.enabled && item.name.toLowerCase() === command);
  if (!api) return null;
  const rest = firstBreak === -1 ? "" : trimmed.slice(firstBreak).trim();
  const parts = rest.split(/\s+/).filter(Boolean);
  return { api, input: rest, args: parts };
}
