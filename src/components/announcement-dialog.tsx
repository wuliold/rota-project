import * as Dialog from "@radix-ui/react-dialog";
import { Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ANNOUNCEMENTS, LATEST_ANNOUNCEMENT } from "@/lib/release";
import { CURRENT_WEB_VERSION } from "@/lib/app-update";

const SEEN_KEY = "rota-announcement-seen";

function readSeen(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function markSeen(version: string) {
  try {
    const seen = readSeen();
    if (!seen.includes(version)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, version]));
  } catch {
    // 隐私模式下 localStorage 不可用，忽略
  }
}

/** 公告版本标识：优先内容版本，保证网页更新也能弹公告 */
function announcementKey(): string {
  return `${LATEST_ANNOUNCEMENT.version}:${CURRENT_WEB_VERSION}`;
}

export function AnnouncementDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useEffect(() => {
    if (!open) return;
    markSeen(announcementKey());
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="sheet-panel glass-strong fixed left-1/2 top-1/2 z-50 flex max-h-[86dvh] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl border border-white/10 p-5 text-paper outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber/15 text-amber">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <div>
                  <Dialog.Title className="font-display text-lg leading-tight">
                    v{LATEST_ANNOUNCEMENT.version} · {LATEST_ANNOUNCEMENT.title}
                  </Dialog.Title>
                  <Dialog.Description className="text-[11px] text-muted">
                    {LATEST_ANNOUNCEMENT.date} 更新
                  </Dialog.Description>
                </div>
              </div>
            </div>
            <Dialog.Close
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"
              aria-label="关闭"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <div className="no-scrollbar mt-4 min-h-0 flex-1 overflow-y-auto">
            <ul className="space-y-2">
              {LATEST_ANNOUNCEMENT.items.map((item, index) => (
                <li key={index} className="flex gap-2.5 rounded-2xl border border-white/8 bg-white/5 px-3 py-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber/20 text-[10px] font-semibold text-amber">
                    {index + 1}
                  </span>
                  <span className="text-pretty text-sm leading-relaxed text-paper/90">{item}</span>
                </li>
              ))}
            </ul>

            {ANNOUNCEMENTS.length > 1 && (
              <details className="mt-4 rounded-2xl border border-white/8 bg-white/5 px-3 py-2">
                <summary className="cursor-pointer text-xs text-muted">往期更新</summary>
                <div className="mt-3 space-y-4">
                  {ANNOUNCEMENTS.slice(1).map((entry) => (
                    <div key={entry.version}>
                      <p className="text-xs font-medium text-amber">
                        v{entry.version} · {entry.title}
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {entry.items.map((item, index) => (
                          <li key={index} className="text-pretty text-xs leading-relaxed text-muted">
                            · {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>

          <Dialog.Close className="btn-accent mt-4 h-11 w-full shrink-0 rounded-2xl text-sm">
            知道啦
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** 首次进入/有新版本时是否需要自动弹公告 */
export function shouldShowAnnouncement(): boolean {
  const key = announcementKey();
  return !readSeen().includes(key);
}

export { ANNOUNCEMENTS };
