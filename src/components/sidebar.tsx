import { Plus, Settings, X } from "lucide-react";
import { useEffect, useState } from "react";
import { allApps, type AppId } from "@/data/apps";
import { useActiveThread, useGroup } from "@/lib/group-store";
import { useAccount } from "@/lib/account-store";
import { InstallButton } from "@/components/install-app";

type SidebarProps = {
  onClose?: () => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
  onAddCustomApp: () => void;
  onPickTopic: (word: string) => void;
  onThreadChange?: () => void;
};

export function Sidebar({ onClose, onOpenSettings, onOpenAccount, onAddCustomApp, onPickTopic, onThreadChange }: SidebarProps) {
  const accountStatus = useAccount((state) => state.status);
  const accountProfile = useAccount((state) => state.profile);
  const threads = useGroup((state) => state.threads);
  const activeId = useGroup((state) => state.activeId);
  const thread = useActiveThread();
  const memberIds = thread?.memberIds ?? [];
  const topics = thread?.topics ?? [];

  const pull = useGroup((state) => state.pull);
  const kick = useGroup((state) => state.kick);
  const clearChat = useGroup((state) => state.clearChat);
  const forgetTopic = useGroup((state) => state.forgetTopic);
  const autoReply = useGroup((state) => state.autoReply);
  const setAutoReply = useGroup((state) => state.setAutoReply);
  const customApps = useGroup((state) => state.customApps);
  const newThread = useGroup((state) => state.newThread);
  const switchThread = useGroup((state) => state.switchThread);
  const deleteThread = useGroup((state) => state.deleteThread);

  const [armedClear, setArmedClear] = useState(false);
  const [canDrag, setCanDrag] = useState(false);

  useEffect(() => {
    setCanDrag(window.matchMedia("(pointer: fine)").matches);
  }, []);

  useEffect(() => {
    setArmedClear(false);
  }, [activeId]);

  const apps = allApps(customApps);
  // QQ 式置顶：置顶群排前面，其余按最近更新排序
  const sortedThreads = [...threads].sort((a, b) => {
    if (a.profile.pinned !== b.profile.pinned) return a.profile.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-2 px-5 pt-6 pb-4">
        <div className="min-w-0">
          <p className="font-display text-3xl text-balance">Rota</p>
          <p className="mt-1 text-xs text-pretty text-muted">
            把手机里装的 AI 应用，拉进同一个群。
          </p>
        </div>
        {onClose ? (
          <button
            type="button"
            aria-label="关闭侧边栏"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-paper"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="no-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {/* 会话列表（多开对话） */}
        <section>
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-xs tracking-wide text-muted">会话 · {threads.length}</h3>
            <button
              type="button"
              onClick={() => {
                newThread();
                onThreadChange?.();
                onClose?.();
              }}
              className="glass-soft flex h-8 items-center gap-1 rounded-full px-2.5 text-xs text-paper"
            >
              <Plus className="size-3.5 text-amber" aria-hidden />
              新开对话
            </button>
          </div>
          <ul className="mt-2 space-y-1.5">
            {sortedThreads.map((item) => {
              const active = item.id === activeId;
              const last = item.messages[item.messages.length - 1];
              const preview = !last
                ? "还没有消息"
                : last.kind === "sticker"
                  ? `[表情包]${last.caption ? ` ${last.caption}` : ""}`
                  : last.kind === "vision"
                    ? `[图片]${last.caption}`
                    : last.text;
              return (
                <li key={item.id}>
                  <div
                    className={`flex items-center gap-1 rounded-2xl border px-1 py-1 transition ${
                      active ? "border-amber/70 bg-amber/10" : "border-white/8 bg-white/5"
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`切换到对话：${item.name}`}
                      onClick={() => {
                        if (item.id !== activeId) {
                          switchThread(item.id);
                          onThreadChange?.();
                        }
                        onClose?.();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left"
                    >
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-lg ${
                          active ? "bg-amber/25" : "bg-white/10"
                        }`}
                      >
                        {item.profile.avatar.startsWith("data:image/") ? (
                          <img src={item.profile.avatar} alt="" className="h-full w-full rounded-xl object-cover" />
                        ) : item.profile.avatar ? (
                          item.profile.avatar
                        ) : (
                          <span className="text-xs font-medium">{item.memberIds.length}</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          {item.profile.pinned && <span className="shrink-0 text-[10px] text-amber">置顶</span>}
                          <span className="truncate text-sm text-paper">{item.name}</span>
                          {item.profile.muted && <span className="shrink-0 text-[11px] text-muted">🔕</span>}
                          {active && <span className="shrink-0 text-[10px] text-amber">当前</span>}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {item.profile.notice ? `公告：${item.profile.notice}` : preview}
                        </span>
                      </span>
                    </button>
                    {threads.length > 1 && (
                      <button
                        type="button"
                        aria-label={`删除对话：${item.name}`}
                        onClick={() => {
                          deleteThread(item.id);
                          onThreadChange?.();
                        }}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 最近聊过 + 自动接话 */}
        <section>
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-xs text-muted">最近聊过</h3>
            <button
              type="button"
              role="switch"
              aria-checked={autoReply}
              aria-label="自动接话"
              onClick={() => setAutoReply(!autoReply)}
              className="glass-soft flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs text-muted"
            >
              <span
                className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${autoReply ? "bg-amber" : "bg-white/20"}`}
              >
                <span
                  className={`block h-3 w-3 rounded-full bg-white shadow transition-transform ${autoReply ? "translate-x-3.5" : "translate-x-0"}`}
                />
              </span>
              <span className="whitespace-nowrap leading-none">自动接话</span>
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {topics.length ? (
              topics.slice(0, 8).map((topic) => (
                <span
                  key={topic.word}
                  className="glass-soft flex h-8 items-center rounded-full pl-2.5 pr-1 text-xs text-paper"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPickTopic(topic.word);
                      onClose?.();
                    }}
                    className="max-w-[7.5rem] truncate"
                    title={`接着聊：${topic.word}`}
                  >
                    #{topic.word}
                  </button>
                  <button
                    type="button"
                    aria-label={`删除话题：${topic.word}`}
                    onClick={() => forgetTopic(topic.word)}
                    className="ml-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-paper"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))
            ) : (
              <span className="px-1 text-xs text-muted">聊两句就会记住关键词</span>
            )}
          </div>
        </section>

        {/* 手机里的 AI */}
        <section>
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-xs text-muted">手机里的 AI · {memberIds.length} 在群</h3>
            <span className="text-[11px] text-muted">点按拉进群</span>
          </div>
          <div className="phone-bezel mt-2">
            <ul className="grid grid-cols-3 gap-x-2 gap-y-3">
              {apps.map((app) => {
                const inside = memberIds.includes(app.id);
                return (
                  <li key={app.id} className="flex min-w-0 flex-col items-center gap-1 text-center">
                    <button
                      type="button"
                      className={`app-icon grid h-14 w-14 place-items-center overflow-hidden font-display text-xl ${inside ? "is-in" : ""} ${canDrag ? "cursor-grab" : ""}`}
                      draggable={canDrag}
                      aria-label={inside ? `${app.name}已在群里` : `把${app.name}拉进群`}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("application/x-jiqun", app.id);
                        event.dataTransfer.setData("text/plain", app.id);
                        event.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => {
                        if (!inside) pull(app.id);
                      }}
                    >
                      {app.avatar ? (
                        <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        app.mark
                      )}
                    </button>
                    <span className="w-full truncate text-xs text-paper">{app.name}</span>
                    <button
                      type="button"
                      className={`h-10 w-full rounded-full px-2 text-xs ${inside ? "border border-white/15 text-muted" : "btn-accent"}`}
                      onClick={() => (inside ? kick(app.id as AppId) : pull(app.id))}
                    >
                      {inside ? "移出" : "拉进群"}
                    </button>
                  </li>
                );
              })}
              {/* 自由加 AI：不限制内置名单，自己起名、写人设、传设定图 */}
              <li className="flex min-w-0 flex-col items-center gap-1 text-center">
                <button
                  type="button"
                  className="app-icon grid h-14 w-14 place-items-center overflow-hidden font-display text-xl"
                  aria-label="自由加一个 AI"
                  onClick={() => {
                    onAddCustomApp();
                    onClose?.();
                  }}
                >
                  <Plus className="size-5 text-amber" aria-hidden />
                </button>
                <span className="w-full truncate text-xs text-paper">自由加 AI</span>
                <button
                  type="button"
                  className="btn-accent h-10 w-full rounded-full px-2 text-xs"
                  onClick={() => {
                    onAddCustomApp();
                    onClose?.();
                  }}
                >
                  + 自定义
                </button>
              </li>
            </ul>
          </div>
          <p className="mt-3 px-1 text-[11px] text-pretty text-muted">
            回复模仿这些 App 的口气，由 Rota 生成，不是官方账号在线。想加谁就点「自由加 AI」。
          </p>
        </section>
      </div>

      <div className="border-t border-white/10 px-4 pt-3 pb-4">
        <button
          type="button"
          onClick={onOpenAccount}
          className="glass-soft mb-2 flex h-11 w-full items-center gap-2.5 rounded-2xl px-3 text-left text-xs text-paper"
        >
          <span className="app-icon grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full font-display text-xs">
            {accountStatus === "signed_in"
              ? accountProfile.avatar || accountProfile.nickname.slice(0, 1) || "我"
              : "登"}
          </span>
          <span className="min-w-0 flex-1 truncate">
            {accountStatus === "signed_in"
              ? accountProfile.nickname || "已登录 · 编辑资料"
              : accountStatus === "loading"
                ? "账号加载中…"
                : "手机号登录 · 保存资料与记忆"}
          </span>
          <span className="shrink-0 text-[11px] text-muted">
            {accountStatus === "signed_in" ? "已登录" : "去登录"}
          </span>
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="glass-soft flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs text-paper"
          >
            <Settings className="size-4 shrink-0 text-amber" aria-hidden />
            <span className="truncate">设置与自定义</span>
          </button>
          <InstallButton />
        </div>
        <button
          type="button"
          className="mt-2 h-10 w-full rounded-full border border-white/10 px-3 text-xs text-muted"
          onClick={() => {
            if (!armedClear) {
              setArmedClear(true);
              return;
            }
            clearChat();
            setArmedClear(false);
          }}
        >
          {armedClear ? "再点一次，清空当前对话" : "清空当前对话"}
        </button>
      </div>
    </div>
  );
}
