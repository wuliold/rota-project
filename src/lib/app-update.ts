import { RELEASE } from "@/lib/release";

export type UpdateInfo = {
  versionCode: number;
  versionName: string;
  notes?: string;
  url?: string;
  webVersion?: string;
};

export type UpdateCheck = {
  native: boolean;
  currentCode: number;
  currentName: string;
  latest?: UpdateInfo;
  /** 有更新的安装包 */
  hasUpdate: boolean;
  /** 安装包没变但网页内容有更新（需要刷新页面） */
  hasWebUpdate: boolean;
  error?: string;
};

export type NativeBridge = {
  getVersionCode?: () => number;
  getVersionName?: () => string;
  startUpdate?: () => void;
  checkUpdate?: () => void;
  openInBrowser?: (url: string) => void;
};

/** 当前这份网页代码的内容版本（编译进包里，用于和服务端比对） */
export const CURRENT_WEB_VERSION: string = RELEASE.webVersion;

export function nativeBridge(): NativeBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { JiqunNative?: NativeBridge }).JiqunNative;
}

/** 当前页面地址里的 sharecode（应用内通过 ?sharecode=xxx 打开）。 */
export function currentShareCode(): string {
  if (typeof window === "undefined") return "";
  try {
    return new URLSearchParams(window.location.search).get("sharecode") ?? "";
  } catch {
    return "";
  }
}

function fallbackVersionCode(): number {
  if (typeof window === "undefined") return 0;
  const raw = (window as Window & { __ROTA_WEB_VERSION_CODE__?: unknown }).__ROTA_WEB_VERSION_CODE__;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** 读取当前安装包版本（兼容旧版原生桥没有返回版本名的情况）。 */
export function currentAppVersion(): { code: number; name: string } {
  const native = nativeBridge();
  const rawCode = Number(native?.getVersionCode?.() ?? fallbackVersionCode());
  const code = Number.isFinite(rawCode) ? rawCode : 0;
  let name = "";
  try {
    const raw = native?.getVersionName?.();
    if (typeof raw === "string" && raw.trim()) name = raw.trim();
  } catch {
    name = "";
  }
  if (!name && RELEASE.versionCode === code) name = RELEASE.versionName;
  return { code, name };
}

function normalizeInfo(data: Partial<UpdateInfo>): UpdateInfo {
  return {
    versionCode: Number(data.versionCode ?? 0),
    versionName: String(data.versionName ?? ""),
    notes: typeof data.notes === "string" ? data.notes : "",
    url: typeof data.url === "string" ? data.url : "",
    webVersion: typeof data.webVersion === "string" ? data.webVersion : "",
  };
}

async function readJson(url: string): Promise<UpdateInfo | null> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    const text = await response.text();
    if (!response.ok || !text.trim().startsWith("{")) return null;
    return normalizeInfo(JSON.parse(text) as Partial<UpdateInfo>);
  } catch {
    return null;
  }
}

export async function fetchUpdateInfo(): Promise<UpdateInfo> {
  const code = currentShareCode();
  const params = new URLSearchParams();
  if (code) params.set("sharecode", code);
  params.set("t", String(Date.now()));
  const query = params.toString();

  // 1) 优先走动态接口（服务端永不缓存），能同时拿到安装包版本与内容版本
  const dynamic = await readJson(`/api/version?${query}`);
  if (dynamic && dynamic.versionCode > 0) return dynamic;

  // 2) 退回静态清单（兼容旧部署），显式带 sharecode
  const fromManifest = await readJson(`/update.json?${query}`);
  if (fromManifest && fromManifest.versionCode > 0) return fromManifest;

  // 3) 连 sharecode 都没有时，靠 cookie 试一次
  const plain = await readJson(`/update.json?t=${Date.now()}`);
  if (plain && plain.versionCode > 0) return plain;

  throw new Error("版本信息读取失败");
}

export async function checkUpdate(): Promise<UpdateCheck> {
  const native = nativeBridge();
  const current = currentAppVersion();
  const currentCode = current.code;
  const currentName = current.name || (native ? "" : "网页版");
  if (!native) {
    return { native: false, currentCode, currentName, hasUpdate: false, hasWebUpdate: false };
  }
  try {
    const latest = await fetchUpdateInfo();
    const hasUpdate = latest.versionCode > currentCode;
    const hasWebUpdate =
      !hasUpdate &&
      Boolean(latest.webVersion) &&
      latest.webVersion !== CURRENT_WEB_VERSION;
    return {
      native: true,
      currentCode,
      currentName,
      latest,
      hasUpdate,
      hasWebUpdate,
    };
  } catch (error) {
    return {
      native: true,
      currentCode,
      currentName,
      hasUpdate: false,
      hasWebUpdate: false,
      error: error instanceof Error ? error.message : "检查更新失败",
    };
  }
}

export function apkDownloadUrl(info: UpdateInfo): string {
  if (!info.url || typeof window === "undefined") return "";
  try {
    const base = new URL(info.url, window.location.origin);
    if (!base.searchParams.has("sharecode")) {
      const current = currentShareCode();
      if (current) base.searchParams.set("sharecode", current);
    }
    return base.toString();
  } catch {
    return "";
  }
}

/** 带时间戳重新加载当前页面，绕过 WebView / 浏览器缓存拿到最新网页内容。 */
export function refreshToLatestContent() {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("_", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

/**
 * 旧版安装包（1.2.2 及以前）的应用内安装器在部分安卓机上会失败：
 * 这类版本直接走浏览器下载安装，成功率最高。
 */
export const LEGACY_INSTALLER_MAX_CODE = 7;

export function isLegacyInstaller(currentCode: number): boolean {
  return currentCode > 0 && currentCode <= LEGACY_INSTALLER_MAX_CODE;
}

export type UpdateStatus = { state: string; value: string };

const statusListeners = new Set<(status: UpdateStatus) => void>();
let statusBridgeInstalled = false;

/** 原生安装器把下载/安装状态回调到 window.__jiqunUpdateStatus，这里统一转给订阅方。 */
export function installStatusBridge() {
  if (typeof window === "undefined" || statusBridgeInstalled) return;
  statusBridgeInstalled = true;
  (window as Window & { __jiqunUpdateStatus?: (state: string, value: string) => void }).__jiqunUpdateStatus = (
    state,
    value,
  ) => {
    for (const listener of [...statusListeners]) listener({ state, value: value ?? "" });
  };
}

export function subscribeUpdateStatus(listener: (status: UpdateStatus) => void): () => void {
  installStatusBridge();
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function startNativeUpdate(): boolean {
  const native = nativeBridge();
  if (!native?.startUpdate) return false;
  native.startUpdate();
  return true;
}
