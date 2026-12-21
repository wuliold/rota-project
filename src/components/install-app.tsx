import * as Dialog from "@radix-ui/react-dialog";
import { Check, Copy, Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apkDownloadUrl, fetchUpdateInfo } from "@/lib/app-update";
import { RELEASE } from "@/lib/release";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Env = { ios: boolean; android: boolean; inApp: boolean; standalone: boolean };

function readEnv(): Env {
  const ua = navigator.userAgent || "";
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    /JiqunApp\//.test(ua);
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp =
    /MicroMessenger|QQ\/|Weibo|DingTalk|WorkBuddy|CodeBuddy|Alipay/i.test(ua) ||
    (ios && !/Safari\//.test(ua)) ||
    (android && /\bwv\b/.test(ua));
  return { ios, android, inApp, standalone };
}

export function InstallButton() {
  const [env, setEnv] = useState<Env | null>(null);
  const [installed, setInstalled] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const promptRef = useRef<InstallPromptEvent | null>(null);

  useEffect(() => {
    const next = readEnv();
    setEnv(next);
    if (next.standalone) setInstalled(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      promptRef.current = event as InstallPromptEvent;
    };
    const onInstalled = () => {
      setInstalled(true);
      promptRef.current = null;
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || env?.standalone) return null;

  async function downloadApk() {
    // 网页上的「安装」直接下载安装包：先取线上版本信息拿到下载地址，
    // 再交给系统浏览器打开（安卓上会走下载 → 点开安装）。
    let url = "";
    try {
      const info = await fetchUpdateInfo();
      url = apkDownloadUrl(info);
    } catch {
      // 取版本失败时退回包内写死的地址
    }
    if (!url && typeof window !== "undefined") {
      url = new URL(RELEASE.url, window.location.origin).toString();
    }
    if (!url) {
      setOpen(true);
      return;
    }
    const native = typeof window !== "undefined"
      ? (window as Window & { JiqunNative?: { openInBrowser?: (url: string) => void } }).JiqunNative
      : undefined;
    if (native?.openInBrowser) {
      native.openInBrowser(url);
    } else {
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) window.location.href = url;
    }
  }

  async function install() {
    // 安卓（含 App 内 WebView）直接下载安装包；iOS 不能装 APK，保留 PWA 引导。
    if (env?.android && !env?.ios) {
      await downloadApk();
      return;
    }
    const current = promptRef.current;
    if (!current) {
      setOpen(true);
      return;
    }
    try {
      await current.prompt();
      const choice = await current.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      setOpen(true);
    }
    promptRef.current = null;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const steps = env?.ios
    ? [
        "用 Safari 打开本页",
        "点底部「分享」按钮（方框加向上箭头）",
        "选择「添加到主屏幕」",
        "点右上角「添加」，桌面就会出现 Rota",
      ]
    : env?.android
      ? [
          "用 Chrome 或手机自带浏览器打开本页",
          "点右上角「⋮」菜单",
          "选择「添加到主屏幕」或「安装应用」",
          "确认后桌面就会出现 Rota",
        ]
      : [
          "用 Chrome / Edge 打开本页",
          "点地址栏右侧的安装图标",
          "或打开浏览器菜单，选择「安装 Rota」",
        ];

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        aria-label={env?.android ? "下载安装包" : "安装到手机"}
        className="flex h-11 shrink-0 items-center gap-1 rounded-full border border-amber px-3 text-sm text-amber"
      >
        <Download className="size-4" aria-hidden />
        {env?.android ? "下载安装包" : "安装"}
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="sheet-panel fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl glass-strong border border-white/10 p-5 text-paper outline-none">
            <div className="flex items-start justify-between gap-3">
              <Dialog.Title className="font-display text-xl">把 Rota 装到手机</Dialog.Title>
              <Dialog.Close
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"
                aria-label="关闭"
              >
                <X className="size-4" aria-hidden />
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-1 text-sm text-pretty text-muted">
              装好后桌面会出现 Rota 图标，点开就是全屏 App，没有地址栏。
            </Dialog.Description>
            {env?.inApp && (
              <p className="mt-3 rounded-2xl border border-amber bg-amber/10 px-3 py-2 text-sm text-pretty text-amber">
                你现在在 App 内置浏览器里，先点右上角「···」选「在浏览器打开」，再按下面的步骤安装。
              </p>
            )}
            <ol className="mt-4 space-y-2.5 text-sm">
              {steps.map((step, index) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber text-xs font-bold text-amber-ink">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-pretty">{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/6 px-3 py-2">
              <span className="text-xs text-muted">想在手机浏览器里打开？</span>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 text-xs text-paper"
              >
                {copied ? (
                  <Check className="size-3.5 text-amber" aria-hidden />
                ) : (
                  <Copy className="size-3.5" aria-hidden />
                )}
                {copied ? "已复制" : "复制链接"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
