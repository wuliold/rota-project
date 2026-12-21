import * as Dialog from "@radix-ui/react-dialog";
import { Bell, BellOff, Camera, Check, Copy, Pin, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { allApps, lookupApp, type AppId } from "@/data/apps";
import { compressSquareImage } from "@/lib/image";
import {
  groupAvatarChoices,
  useActiveThread,
  useGroup,
} from "@/lib/group-store";

export function GroupInfoDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const thread = useActiveThread();
  const customApps = useGroup((state) => state.customApps);
  const updateProfile = useGroup((state) => state.updateProfile);
  const rename = useGroup((state) => state.rename);
  const pull = useGroup((state) => state.pull);
  const kick = useGroup((state) => state.kick);
  const togglePin = useGroup((state) => state.togglePin);
  const toggleMute = useGroup((state) => state.toggleMute);

  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [myNickname, setMyNickname] = useState("");
  const [copied, setCopied] = useState(false);
  const [tip, setTip] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!thread) return;
    setName(thread.name);
    setNotice(thread.profile.notice);
    setMyNickname(thread.profile.myNickname);
    setTip("");
  }, [thread?.id, thread?.name, thread?.profile.notice, thread?.profile.myNickname]);

  if (!thread) return null;
  const profile = thread.profile;
  const apps = allApps(customApps);
  const memberIds = thread.memberIds;

  function flash(msg: string) {
    setTip(msg);
    window.setTimeout(() => setTip(""), 1600);
  }

  function saveName() {
    const clean = name.trim().slice(0, 16);
    if (clean && clean !== thread!.name) rename(clean);
    else setName(thread!.name);
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(profile.number);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      flash(`群号：${profile.number}`);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="sheet-panel fixed left-1/2 top-1/2 z-50 max-h-[88dvh] w-[min(94vw,30rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl glass-strong border border-white/10 p-5 text-paper outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="上传群头像"
                onClick={() => avatarInputRef.current?.click()}
                className="group relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-amber/15 text-3xl"
              >
                {profile.avatar.startsWith("data:image/") ? (
                  <img src={profile.avatar} alt="群头像" className="h-full w-full object-cover" />
                ) : (
                  profile.avatar || "🤖"
                )}
                <span className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                  <Camera className="size-5 text-white" aria-hidden />
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void compressSquareImage(file, 160, 0.78).then((url) => {
                      updateProfile({ avatar: url });
                      flash("群头像已换成你上传的图");
                    }).catch(() => flash("这张图处理不了，换一张"));
                  }
                  event.target.value = "";
                }}
              />
              <div className="min-w-0">
                <Dialog.Title className="font-display text-xl">{thread.name}</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-muted">
                  群号 {profile.number} · {memberIds.length} 个成员
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"
              aria-label="关闭"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          {tip ? (
            <p className="mt-3 rounded-2xl border border-amber bg-amber/10 px-3 py-2 text-sm text-amber">
              {tip}
            </p>
          ) : null}

          {/* 群头像 */}
          <section className="mt-5">
            <h4 className="mb-2 text-xs tracking-wide text-muted">群头像</h4>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {groupAvatarChoices().map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`设置群头像 ${emoji}`}
                  onClick={() => {
                    updateProfile({ avatar: emoji });
                    flash("群头像已更新");
                  }}
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-2xl transition ${
                    profile.avatar === emoji ? "bg-amber/25 ring-2 ring-amber" : "bg-white/6"
                  }`}
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                aria-label="自定义群头像（上传图片）"
                onClick={() => avatarInputRef.current?.click()}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber/15 text-amber"
              >
                <Camera className="size-5" aria-hidden />
              </button>
              {profile.avatar ? (
                <button
                  type="button"
                  aria-label="清除群头像"
                  onClick={() => updateProfile({ avatar: "" })}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/6 text-muted"
                >
                  <X className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
          </section>

          {/* 群名称 */}
          <section className="mt-5">
            <h4 className="mb-2 text-xs tracking-wide text-muted">群名称</h4>
            <div className="flex gap-2">
              <input
                value={name}
                maxLength={16}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveName()}
                className="h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/6 px-3 text-sm text-paper outline-none"
              />
              <button
                type="button"
                onClick={saveName}
                className="btn-accent h-11 shrink-0 rounded-2xl px-4 text-sm"
              >
                保存
              </button>
            </div>
          </section>

          {/* 群公告 */}
          <section className="mt-5">
            <h4 className="mb-2 text-xs tracking-wide text-muted">群公告</h4>
            <textarea
              value={notice}
              maxLength={200}
              rows={3}
              placeholder="写点群规、话题或想说的话，群里会置顶显示"
              onChange={(e) => setNotice(e.target.value)}
              onBlur={() => updateProfile({ notice })}
              className="w-full resize-none rounded-2xl border border-white/10 bg-white/6 px-3 py-2 text-sm text-paper outline-none placeholder:text-muted/70"
            />
            <p className="mt-1 text-right text-[11px] text-muted">{notice.length}/200</p>
          </section>

          {/* 我的群昵称 */}
          <section className="mt-3">
            <h4 className="mb-2 text-xs tracking-wide text-muted">我在本群的昵称</h4>
            <input
              value={myNickname}
              maxLength={12}
              placeholder="不填则用账号昵称"
              onChange={(e) => setMyNickname(e.target.value)}
              onBlur={() => updateProfile({ myNickname })}
              className="h-11 w-full rounded-2xl border border-white/10 bg-white/6 px-3 text-sm text-paper outline-none placeholder:text-muted/70"
            />
          </section>

          {/* 群设置开关 */}
          <section className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-white/4">
            <button
              type="button"
              onClick={() => togglePin(thread.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm"
            >
              <Pin className="size-4 shrink-0 text-amber" aria-hidden />
              <span className="min-w-0 flex-1">置顶这个群</span>
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                  profile.pinned ? "bg-amber text-amber-ink" : "bg-white/10 text-transparent"
                }`}
              >
                <Check className="size-3.5" aria-hidden />
              </span>
            </button>
            <div className="h-px bg-white/8" />
            <button
              type="button"
              onClick={() => toggleMute(thread.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm"
            >
              {profile.muted ? (
                <BellOff className="size-4 shrink-0 text-amber" aria-hidden />
              ) : (
                <Bell className="size-4 shrink-0 text-amber" aria-hidden />
              )}
              <span className="min-w-0 flex-1">消息免打扰</span>
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                  profile.muted ? "bg-amber text-amber-ink" : "bg-white/10 text-transparent"
                }`}
              >
                <Check className="size-3.5" aria-hidden />
              </span>
            </button>
            <div className="h-px bg-white/8" />
            <button
              type="button"
              onClick={() => void copyNumber()}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm"
            >
              {copied ? (
                <Check className="size-4 shrink-0 text-amber" aria-hidden />
              ) : (
                <Copy className="size-4 shrink-0 text-amber" aria-hidden />
              )}
              <span className="min-w-0 flex-1">复制群号</span>
              <span className="shrink-0 text-xs text-muted">{copied ? "已复制" : profile.number}</span>
            </button>
          </section>

          {/* 群成员 */}
          <section className="mt-5">
            <div className="mb-2 flex items-center gap-2">
              <Users className="size-4 text-amber" aria-hidden />
              <h4 className="text-xs tracking-wide text-muted">群成员 · 点按拉进/移出</h4>
            </div>
            <div className="flex flex-wrap gap-2">
              {apps.map((app) => {
                const inside = memberIds.includes(app.id as AppId);
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => (inside ? kick(app.id as AppId) : pull(app.id as AppId))}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs ${
                      inside
                        ? "border-amber/60 bg-amber/10 text-paper"
                        : "border-white/10 bg-white/5 text-muted"
                    }`}
                  >
                    <span className="grid h-5 w-5 place-items-center overflow-hidden rounded-full bg-white/10 text-[10px]">
                      {app.avatar ? (
                        <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        app.mark
                      )}
                    </span>
                    {lookupApp(app.id, customApps)?.name ?? app.name}
                    {inside ? <Check className="size-3 text-amber" aria-hidden /> : <span className="text-amber">+</span>}
                  </button>
                );
              })}
            </div>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
