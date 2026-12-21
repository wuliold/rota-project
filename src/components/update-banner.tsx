import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  apkDownloadUrl,
  checkUpdate,
  isLegacyInstaller,
  nativeBridge,
  refreshToLatestContent,
  startNativeUpdate,
  subscribeUpdateStatus,
  type UpdateInfo,
} from "@/lib/app-update";

type Phase =
  | "idle"
  | "downloading"
  | "permission"
  | "installing"
  | "cancelled"
  | "browser"
  | "error"
  | "latest";

export function UpdateBanner() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [contentInfo, setContentInfo] = useState<UpdateInfo | null>(null);
  const [currentCode, setCurrentCode] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [hiddenFor, setHiddenFor] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    const unsubscribe = subscribeUpdateStatus(({ state, value }) => {
      if (!alive) return;
      if (state === "downloading") {
        setPhase("downloading");
        setProgress(Number(value) || 0);
      } else if (state === "installing") {
        setPhase("installing");
      } else if (state === "permission") {
        setPhase("permission");
      } else if (state === "cancelled") {
        setPhase("cancelled");
      } else if (state === "error") {
        setPhase("error");
        setError(value || "更新失败");
      } else if (state === "latest") {
        setPhase("latest");
      }
    });

    async function refresh() {
      if (!nativeBridge()) return;
      try {
        const result = await checkUpdate();
        if (!alive) return;
        setCurrentCode(result.currentCode);
        if (result.hasUpdate && result.latest) {
          const latest = result.latest;
          setContentInfo(null);
          setInfo((prev) => {
            if (prev?.versionCode !== latest.versionCode) {
              // 发现更新的版本时重新出现（即便上次点了「稍后」）
              setPhase("idle");
              setHiddenFor("");
            }
            return latest;
          });
        } else if (result.hasWebUpdate && result.latest) {
          setInfo(null);
          setContentInfo(result.latest);
        } else {
          setContentInfo(null);
        }
      } catch {
        // 检查失败不打扰用户，下次自动再试
      }
    }

    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (phase !== "downloading" || progress > 0) return;
    const timer = window.setTimeout(() => {
      setPhase("error");
      setError("下载没有开始");
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [phase, progress]);

  if (!info && contentInfo) {
    const key = `web:${contentInfo.webVersion ?? ""}`;
    if (hiddenFor === key) return null;
    return (
      <div className="flex items-center gap-2 border-b border-amber/70 bg-amber/10 px-4 py-2 text-xs text-paper">
        <span className="min-w-0 flex-1 text-pretty">
          <span className="font-medium text-amber">有新内容可以看啦</span>
          {contentInfo.notes ? ` · ${contentInfo.notes}` : ""}
        </span>
        <button
          type="button"
          onClick={refreshToLatestContent}
          className="flex h-8 shrink-0 items-center gap-1 rounded-full btn-accent px-3 text-xs"
        >
          刷新看看
        </button>
        <button
          type="button"
          aria-label="稍后再说"
          onClick={() => setHiddenFor(key)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    );
  }

  if (!info || (hiddenFor && hiddenFor === `apk:${info.versionName}`)) return null;

  const legacy = isLegacyInstaller(currentCode);

  function start() {
    setPhase("downloading");
    setProgress(0);
    setError("");
    startNativeUpdate();
  }

  function browserDownload() {
    if (!info) return;
    const url = apkDownloadUrl(info);
    if (!url) return;
    const native = nativeBridge();
    if (native?.openInBrowser) {
      native.openInBrowser(url);
    } else {
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) window.location.href = url;
    }
    setPhase("browser");
  }

  function primaryAction() {
    if (legacy) browserDownload();
    else start();
  }

  async function copyDownloadLink() {
    if (!info) return;
    const url = apkDownloadUrl(info);
    if (!url) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      try {
        const el = document.createElement("textarea");
        el.value = url;
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand("copy");
        el.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  }

  let statusText = "";
  if (phase === "downloading") statusText = progress > 0 ? `正在下载 ${progress}%` : "正在下载…";
  else if (phase === "installing") statusText = "下载完成，请在系统弹窗里点「安装」";
  else if (phase === "permission") statusText = "请在系统设置里开启「允许安装未知应用」，返回后会自动继续";
  else if (phase === "cancelled") statusText = "安装没有完成，可以重新更新";
  else if (phase === "browser") statusText = "已打开浏览器，下载完点开安装就行";
  else if (phase === "error") statusText = `更新失败：${error}`;

  const showFallback =
    !legacy &&
    (phase === "error" || phase === "permission" || phase === "installing" || phase === "cancelled");

  const primaryLabel = legacy
    ? phase === "browser"
      ? "重新下载"
      : "下载新版安装包"
    : phase === "error" || phase === "permission" || phase === "cancelled"
      ? "重试"
      : "立即更新";

  return (
    <div className="flex flex-col gap-1 border-b border-amber bg-amber/10 px-4 py-2 text-xs text-paper">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-pretty">
          <span className="font-medium text-amber">发现新版本 v{info.versionName}</span>
          {info.notes ? ` · ${info.notes}` : ""}
          {statusText ? `　${statusText}` : ""}
        </span>
        {phase !== "downloading" && phase !== "installing" && (
          <button
            type="button"
            onClick={primaryAction}
            className="flex h-8 shrink-0 items-center gap-1 rounded-full btn-accent px-3 text-xs"
          >
            <Download className="size-3.5" aria-hidden />
            {primaryLabel}
          </button>
        )}
        <button
          type="button"
          aria-label="稍后再说"
          onClick={() => setHiddenFor(`apk:${info.versionName}`)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {(showFallback || (legacy && phase === "idle")) && (
        <div className="flex items-center gap-2 text-muted">
          <span className="min-w-0 flex-1 text-pretty">
            {legacy
              ? copied
                ? "链接已复制，去手机浏览器粘贴打开就能下载"
                : "旧版安装器兼容性不好，已改为浏览器下载：下载完点开安装包就行"
              : phase === "installing"
                ? "系统安装窗口没弹出来？"
                : "装不上？"}
          </span>
          {legacy ? (
            <button
              type="button"
              onClick={() => void copyDownloadLink()}
              className="shrink-0 rounded-full border border-white/20 px-2.5 py-1 text-xs text-paper"
            >
              {copied ? "已复制" : "复制链接"}
            </button>
          ) : (
            <button
              type="button"
              onClick={browserDownload}
              className="shrink-0 rounded-full border border-white/20 px-2.5 py-1 text-xs text-paper"
            >
              用浏览器下载安装
            </button>
          )}
        </div>
      )}
    </div>
  );
}
