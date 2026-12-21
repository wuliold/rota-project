import * as Dialog from "@radix-ui/react-dialog";
import { Check, ImagePlus, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { type ChangeEvent, useEffect, useState } from "react";
import { APPS, type CustomApp } from "@/data/apps";
import {
  DEFAULT_PROMPTS,
  MAX_CUSTOM_APPS,
  MAX_PROMPTS,
  useActiveThread,
  useGroup,
} from "@/lib/group-store";
import { ACCENTS, BGS } from "@/lib/theme";
import { emptyMemory, levelOf, type MemoryKind } from "@/lib/memory";
import { useCustomApis, EXAMPLE_API, MAX_APIS, type ApiMethod, type CustomApi } from "@/lib/custom-apis";
import { compressImage, compressSquareImage } from "@/lib/image";
import {
  apkDownloadUrl,
  checkUpdate,
  CURRENT_WEB_VERSION,
  currentAppVersion,
  isLegacyInstaller,
  nativeBridge,
  refreshToLatestContent,
  startNativeUpdate,
  subscribeUpdateStatus,
  type UpdateInfo,
} from "@/lib/app-update";

export type SettingsTabId = "look" | "content" | "persona" | "memory" | "api" | "update";
type TabId = SettingsTabId;

const TABS: [TabId, string][] = [
  ["look", "外观"],
  ["content", "内容"],
  ["persona", "人设"],
  ["memory", "记忆"],
  ["api", "接口"],
  ["update", "更新"],
];

const METHODS: ApiMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];


export function SettingsDialog({
  open,
  onOpenChange,
  initialTab,
  onOpenAnnouncement,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: TabId;
  onOpenAnnouncement?: () => void;
}) {
  const [tab, setTab] = useState<TabId>(initialTab ?? "look");
  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  const appearance = useGroup((state) => state.appearance);
  const setAppearance = useGroup((state) => state.setAppearance);
  const rename = useGroup((state) => state.rename);
  const thread = useActiveThread();
  const groupName = thread?.name ?? "AI 小群";
  const quickPrompts = useGroup((state) => state.quickPrompts);
  const setQuickPrompts = useGroup((state) => state.setQuickPrompts);
  const customApps = useGroup((state) => state.customApps);
  const addCustomApp = useGroup((state) => state.addCustomApp);
  const updateCustomApp = useGroup((state) => state.updateCustomApp);
  const removeCustomApp = useGroup((state) => state.removeCustomApp);
  const backgroundImage = useGroup((state) => state.backgroundImage);
  const setBackgroundImage = useGroup((state) => state.setBackgroundImage);
  const memories = useGroup((state) => state.memories);
  const removeMemory = useGroup((state) => state.removeMemory);
  const clearMemories = useGroup((state) => state.clearMemories);
  const addMemory = useGroup((state) => state.addMemory);

  const [imageBusy, setImageBusy] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryKind, setMemoryKind] = useState<MemoryKind>("like");
  const [memoryApp, setMemoryApp] = useState<string>("");
  const [nameDraft, setNameDraft] = useState(groupName);
  const [promptDraft, setPromptDraft] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [appName, setAppName] = useState("");
  const [appMark, setAppMark] = useState("");
  const [appPersona, setAppPersona] = useState("");
  const [appVoice, setAppVoice] = useState("");
  const [appAvatar, setAppAvatar] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);

  // 外接接口配置
  const apis = useCustomApis((state) => state.apis);
  const addApi = useCustomApis((state) => state.addApi);
  const updateApi = useCustomApis((state) => state.updateApi);
  const removeApi = useCustomApis((state) => state.removeApi);
  const toggleApi = useCustomApis((state) => state.toggleApi);
  const [editingApiId, setEditingApiId] = useState<string | null>(null);
  const [apiDraft, setApiDraft] = useState<Omit<CustomApi, "id">>({ ...EXAMPLE_API });

  const [versionMsg, setVersionMsg] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [updateCode, setUpdateCode] = useState(0);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [refreshNeeded, setRefreshNeeded] = useState("");
  const [latestInfo, setLatestInfo] = useState<UpdateInfo | null>(null);
  const native = nativeBridge();
  const current = currentAppVersion();
  const versionLabel = native
    ? current.code
      ? `v${current.name || current.code}（${current.code}）`
      : "未知版本"
    : "网页版（始终最新）";

  useEffect(() => {
    if (open) {
      setTab("look");
      setVersionMsg("");
      setDownloadUrl("");
      setUpdateCode(0);
      setUpdateBusy(false);
      setRefreshNeeded("");
      setLatestInfo(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    return subscribeUpdateStatus(({ state, value }) => {
      if (state === "downloading") {
        setUpdateBusy(true);
        const pct = Number(value) || 0;
        setVersionMsg(pct > 0 ? `正在下载新版 ${pct}%…` : "正在下载新版…");
      } else if (state === "installing") {
        setUpdateBusy(true);
        setVersionMsg("下载完成，请在系统弹窗里点「安装」");
      } else if (state === "permission") {
        setUpdateBusy(false);
        setVersionMsg("请在系统设置里开启「允许安装未知应用」，返回后会自动继续");
      } else if (state === "cancelled") {
        setUpdateBusy(false);
        setVersionMsg("安装没有完成，可以再点一次「立即更新」");
      } else if (state === "error") {
        setUpdateBusy(false);
        setVersionMsg(`更新失败：${value || "请重试"}`);
      } else if (state === "latest") {
        setUpdateBusy(false);
        setVersionMsg("已是最新版本。");
      }
    });
  }, [open]);

  useEffect(() => {
    if (open) setNameDraft(groupName);
  }, [open, groupName]);

  function commitName() {
    const next = nameDraft.trim().slice(0, 16);
    if (!next) {
      setNameDraft(groupName);
      return;
    }
    rename(next);
  }

  function addPrompt() {
    const value = promptDraft.trim().slice(0, 24);
    if (!value || quickPrompts.length >= MAX_PROMPTS) return;
    if (quickPrompts.includes(value)) {
      setPromptDraft("");
      return;
    }
    setQuickPrompts([...quickPrompts, value]);
    setPromptDraft("");
  }

  async function onPickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    setImageBusy(true);
    try {
      const dataUrl = await compressImage(file);
      setBackgroundImage(dataUrl);
    } catch {
      // 图片读取失败时保留原背景
    } finally {
      setImageBusy(false);
    }
  }

  async function onPickAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    setAvatarBusy(true);
    try {
      setAppAvatar(await compressSquareImage(file));
    } catch {
      // 图片读取失败就保持原头像
    } finally {
      setAvatarBusy(false);
    }
  }

  function resetAppForm() {
    setEditingId(null);
    setAppName("");
    setAppMark("");
    setAppPersona("");
    setAppVoice("");
    setAppAvatar("");
  }

  function resetApiForm() {
    setEditingApiId(null);
    setApiDraft({ ...EXAMPLE_API });
  }

  function startEditApi(api: CustomApi) {
    setEditingApiId(api.id);
    setApiDraft({
      name: api.name,
      desc: api.desc,
      method: api.method,
      url: api.url,
      headers: api.headers,
      body: api.body,
      resultPath: api.resultPath,
      enabled: api.enabled,
    });
  }

  function submitApi() {
    const name = apiDraft.name.trim().replace(/^\/+/, "");
    if (!name || !apiDraft.url.trim()) return;
    const payload: Omit<CustomApi, "id"> = {
      ...apiDraft,
      name,
      url: apiDraft.url.trim(),
    };
    if (editingApiId) {
      updateApi(editingApiId, payload);
    } else {
      if (apis.length >= MAX_APIS) return;
      addApi(payload);
    }
    resetApiForm();
  }

  const canSubmitApi = Boolean(apiDraft.name.trim() && apiDraft.url.trim()) &&
    !apis.some((api) => api.name.toLowerCase() === apiDraft.name.trim().toLowerCase() && api.id !== editingApiId) &&
    (Boolean(editingApiId) || apis.length < MAX_APIS);

  function startEdit(app: CustomApp) {
    setEditingId(app.id);
    setAppName(app.name);
    setAppMark(app.mark);
    setAppPersona(app.persona);
    setAppVoice(app.voice);
    setAppAvatar(app.avatar);
  }

  function submitApp() {
    const name = appName.trim().slice(0, 6);
    if (!name) return;
    const duplicate = customApps.some((app) => app.name === name && app.id !== editingId);
    if (duplicate) return;
    if (editingId) {
      updateCustomApp(editingId, {
        name,
        mark: appMark,
        persona: appPersona,
        voice: appVoice,
        avatar: appAvatar,
      });
    } else {
      if (customApps.length >= MAX_CUSTOM_APPS) return;
      addCustomApp({
        name,
        mark: appMark,
        persona: appPersona,
        voice: appVoice,
        avatar: appAvatar,
      });
    }
    resetAppForm();
  }

  function openApkInBrowser(url: string) {
    if (!url) return;
    const bridge = nativeBridge();
    if (bridge?.openInBrowser) {
      bridge.openInBrowser(url);
    } else {
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) window.location.href = url;
    }
  }

  function directUpdate() {
    if (!downloadUrl) return;
    if (isLegacyInstaller(updateCode) || !native?.startUpdate) {
      openApkInBrowser(downloadUrl);
      setVersionMsg("已打开浏览器下载新安装包，下载完点开安装就行。");
      return;
    }
    setUpdateBusy(true);
    setVersionMsg("正在准备更新…");
    if (!startNativeUpdate()) {
      setUpdateBusy(false);
      openApkInBrowser(downloadUrl);
      setVersionMsg("已打开浏览器下载新安装包，下载完点开安装就行。");
    }
  }

  async function checkForUpdate() {
    setVersionMsg("正在检查…");
    setDownloadUrl("");
    setUpdateBusy(false);
    setRefreshNeeded("");
    setLatestInfo(null);
    const result = await checkUpdate();
    setUpdateCode(result.currentCode);
    setLatestInfo(result.latest ?? null);
    if (result.error) {
      setVersionMsg(`检查失败：${result.error}，请稍后再试。`);
    } else if (result.hasUpdate && result.latest) {
      const latest = result.latest;
      setDownloadUrl(apkDownloadUrl(latest));
      if (isLegacyInstaller(result.currentCode)) {
        setVersionMsg(
          `发现新版本 v${latest.versionName}，点下面「下载新版安装包」就能装（会打开浏览器下载）。`,
        );
      } else {
        setVersionMsg(`发现新版本 v${latest.versionName}，点下面「立即更新」直接下载安装。`);
      }
    } else if (result.hasWebUpdate && result.latest) {
      setRefreshNeeded(result.latest.webVersion || "新");
      setVersionMsg(
        `安装包已是最新，但网页内容有更新（最新内容版本 ${result.latest.webVersion}），点下面「刷新页面」即可看到。`,
      );
    } else if (!native) {
      setVersionMsg(`网页版打开即是最新内容（${CURRENT_WEB_VERSION}），无需更新。`);
    } else {
      const latestName = result.latest?.versionName || result.currentName;
      const latestCode = result.latest?.versionCode || result.currentCode;
      setVersionMsg(`已是最新版本 v${latestName}（${latestCode}），内容版本 ${CURRENT_WEB_VERSION}。`);
    }
  }

  const canSubmitApp =
    Boolean(appName.trim()) &&
    !customApps.some((app) => app.name === appName.trim() && app.id !== editingId) &&
    (Boolean(editingId) || customApps.length < MAX_CUSTOM_APPS);

  function submitMemory() {
    const text = memoryDraft.trim();
    const appId = memoryApp || APPS[0]?.id;
    if (!text || !appId) return;
    addMemory(appId, text, memoryKind);
    setMemoryDraft("");
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="sheet-panel glass-strong fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl border border-white/10 p-5 text-paper outline-none">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="font-display text-xl">设置</Dialog.Title>
            <Dialog.Close
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"
              aria-label="关闭"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-xs text-pretty text-muted">
            外观、内容、人设、记忆和版本更新，分开管好。
          </Dialog.Description>

          <div className="no-scrollbar -mx-1 mt-4 flex shrink-0 gap-1.5 overflow-x-auto px-1" role="tablist">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`h-9 shrink-0 rounded-full px-4 text-xs transition ${
                  tab === id ? "btn-accent" : "glass-soft border border-white/10 text-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div key={tab} className="tab-pane min-h-0 flex-1 overflow-y-auto pt-4">
            {tab === "look" && (
              <div>
                <section>
                  <h3 className="text-xs text-muted">主题色</h3>
                  <div className="mt-2 flex justify-between gap-2">
                    {ACCENTS.map((accent) => {
                      const active = appearance.accent === accent.id;
                      return (
                        <button
                          key={accent.id}
                          type="button"
                          aria-label={`主题色：${accent.name}`}
                          aria-pressed={active}
                          onClick={() => setAppearance({ accent: accent.id })}
                          className="flex flex-1 flex-col items-center gap-1.5"
                        >
                          <span
                            className={`grid h-9 w-9 place-items-center rounded-full ${active ? "ring-2 ring-paper ring-offset-2 ring-offset-ink-2" : ""}`}
                            style={{ background: accent.color }}
                          >
                            {active && (
                              <Check className="size-4" style={{ color: accent.ink }} aria-hidden />
                            )}
                          </span>
                          <span className="text-xs text-muted">{accent.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="mt-5">
                  <h3 className="text-xs text-muted">背景</h3>
                  <div className="mt-2 flex gap-2">
                    {BGS.map((bg) => {
                      const active = appearance.bg === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setAppearance({ bg: bg.id })}
                          className={`flex flex-1 items-center gap-2 rounded-2xl border px-3 py-2 text-sm ${active ? "border-amber text-paper" : "border-white/15 text-muted"}`}
                        >
                          <span
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-lg"
                            style={{ background: bg.ink }}
                          >
                            <span
                              className="block h-2.5 w-2.5 rounded-full"
                              style={{ background: bg.raised }}
                            />
                          </span>
                          {bg.name}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="mt-5">
                  <h3 className="text-xs text-muted">背景图</h3>
                  <div className="mt-2 flex items-center gap-2">
                    <label className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/6 px-3 text-sm text-paper">
                      <ImagePlus className="size-4 shrink-0 text-amber" aria-hidden />
                      <span className="truncate">{backgroundImage ? "从相册换一张" : "从相册选一张"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        aria-label="从相册选择背景图"
                        className="sr-only"
                        onChange={(event) => void onPickImage(event)}
                      />
                    </label>
                    {backgroundImage ? (
                      <button
                        type="button"
                        onClick={() => setBackgroundImage("")}
                        className="h-11 shrink-0 rounded-2xl border border-white/12 px-3 text-sm text-muted"
                      >
                        用默认
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs text-pretty text-muted">
                    {imageBusy
                      ? "图片处理中…"
                      : "铺满整个聊天背景，自动加暗色遮罩保证文字清楚；手机上会打开相册选图。"}
                  </p>
                </section>
              </div>
            )}

            {tab === "content" && (
              <div>
                <section>
                  <h3 className="text-xs text-muted">当前会话名</h3>
                  <input
                    value={nameDraft}
                    maxLength={16}
                    aria-label="群名"
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={commitName}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        commitName();
                      }
                    }}
                    className="mt-2 h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                  />
                </section>

                <section className="mt-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs text-muted">
                      快捷话题（{quickPrompts.length}/{MAX_PROMPTS}）
                    </h3>
                    <button
                      type="button"
                      className="text-xs text-muted underline-offset-2 hover:underline"
                      onClick={() => setQuickPrompts(DEFAULT_PROMPTS)}
                    >
                      恢复默认
                    </button>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {quickPrompts.map((prompt) => (
                      <li
                        key={prompt}
                        className="flex items-center gap-2 rounded-2xl border border-white/8 bg-white/6 px-3 py-1.5 text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate">{prompt}</span>
                        <button
                          type="button"
                          aria-label={`删除话题：${prompt}`}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
                          onClick={() =>
                            setQuickPrompts(quickPrompts.filter((item) => item !== prompt))
                          }
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={promptDraft}
                      maxLength={24}
                      placeholder="新增一个快捷话题"
                      aria-label="新增快捷话题"
                      onChange={(event) => setPromptDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addPrompt();
                        }
                      }}
                      className="h-11 min-w-0 flex-1 rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <button
                      type="button"
                      onClick={addPrompt}
                      disabled={!promptDraft.trim() || quickPrompts.length >= MAX_PROMPTS}
                      className="btn-accent flex h-11 shrink-0 items-center gap-1 rounded-2xl px-3 text-sm disabled:opacity-40"
                    >
                      <Plus className="size-4" aria-hidden />
                      添加
                    </button>
                  </div>
                </section>
              </div>
            )}

            {tab === "persona" && (
              <div>
                <section>
                  <h3 className="text-xs text-muted">
                    自定义 AI 人设（{customApps.length}/{MAX_CUSTOM_APPS}）
                  </h3>
                  <p className="mt-1 text-xs text-pretty text-muted">
                    随便加：给 AI 起名字、写人设和口气（可导入相册设定图），它会出现在侧边栏「手机里的 AI」，拉进群就按你的设定说话。
                  </p>

                  {customApps.length > 0 && (
                    <ul className="mt-2 space-y-1.5">
                      {customApps.map((app) => (
                        <li
                          key={app.id}
                          className="flex items-start gap-2 rounded-2xl border border-white/8 bg-white/6 px-3 py-2"
                        >
                          <span className="app-icon grid h-9 w-9 shrink-0 place-items-center overflow-hidden font-display">
                            {app.avatar ? (
                              <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                            ) : (
                              app.mark
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{app.name}</span>
                            <span className="block truncate text-xs text-muted">
                              {app.persona || "未写人设"}
                              {app.voice ? ` · ${app.voice}` : ""}
                            </span>
                          </span>
                          <button
                            type="button"
                            aria-label={`编辑 ${app.name}`}
                            onClick={() => startEdit(app)}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${app.name}`}
                            onClick={() => removeCustomApp(app.id)}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 space-y-2 rounded-2xl border border-white/8 bg-white/5 p-3">
                    <p className="text-xs text-muted">
                      {editingId ? "编辑人设" : "新人设"}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="app-icon grid h-12 w-12 shrink-0 place-items-center overflow-hidden font-display text-lg">
                        {appAvatar ? (
                          <img src={appAvatar} alt="" className="h-full w-full object-cover" />
                        ) : (
                          (appMark.trim().slice(0, 1) || appName.trim().slice(0, 1) || "?")
                        )}
                      </span>
                      <label className="flex h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-white/6 px-3 text-xs text-paper">
                        <ImagePlus className="size-4 shrink-0 text-amber" aria-hidden />
                        <span className="truncate">
                          {avatarBusy
                            ? "处理中…"
                            : appAvatar
                              ? "从相册换一张设定图"
                              : "从外部导入设定图 / 头像"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="导入 AI 头像设定图"
                          className="sr-only"
                          onChange={(event) => void onPickAvatar(event)}
                        />
                      </label>
                      {appAvatar ? (
                        <button
                          type="button"
                          onClick={() => setAppAvatar("")}
                          className="h-10 shrink-0 rounded-full border border-white/12 px-3 text-xs text-muted"
                        >
                          移除
                        </button>
                      ) : null}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={appName}
                        maxLength={12}
                        placeholder="名字（最多 12 字）"
                        aria-label="自定义 AI 名字"
                        onChange={(event) => setAppName(event.target.value)}
                        className="h-11 min-w-0 flex-1 rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                      />
                      <input
                        value={appMark}
                        maxLength={2}
                        placeholder="头像字"
                        aria-label="自定义 AI 头像字"
                        onChange={(event) => setAppMark(event.target.value)}
                        className="h-11 w-20 shrink-0 rounded-2xl border border-white/8 bg-white/6 px-3 text-center text-sm text-paper outline-none"
                      />
                    </div>
                    <input
                      value={appPersona}
                      maxLength={80}
                      placeholder="人设：身份/性格，比如 毒舌但靠谱的学姐"
                      aria-label="自定义 AI 人设"
                      onChange={(event) => setAppPersona(event.target.value)}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <input
                      value={appVoice}
                      maxLength={120}
                      placeholder="口气：说话方式/口头禅，比如 爱用反问，句子短"
                      aria-label="自定义 AI 口气"
                      onChange={(event) => setAppVoice(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          submitApp();
                        }
                      }}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={submitApp}
                        disabled={!canSubmitApp}
                        className="btn-accent flex h-11 flex-1 items-center justify-center gap-1 rounded-2xl text-sm disabled:opacity-40"
                      >
                        {editingId ? (
                          <Check className="size-4" aria-hidden />
                        ) : (
                          <Plus className="size-4" aria-hidden />
                        )}
                        {editingId ? "保存修改" : "加上这个 AI"}
                      </button>
                      {editingId ? (
                        <button
                          type="button"
                          onClick={resetAppForm}
                          className="h-11 shrink-0 rounded-2xl border border-white/12 px-3 text-sm text-muted"
                        >
                          取消
                        </button>
                      ) : null}
                    </div>
                  </div>
                </section>

                <section className="mt-5">
                  <details className="rounded-2xl border border-white/8 bg-white/5 px-3 py-2">
                    <summary className="cursor-pointer text-xs text-muted">
                      内置人设表（{APPS.length} 个 · 点击展开）
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {APPS.map((app) => (
                        <li key={app.id} className="flex items-start gap-2 rounded-xl bg-white/5 px-2.5 py-2">
                          <span className="app-icon grid h-8 w-8 shrink-0 place-items-center overflow-hidden font-display text-sm">
                            <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm">{app.name}</span>
                            <span className="block text-xs text-pretty text-muted">{app.blurb}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </section>
              </div>
            )}

            {tab === "memory" && (
              <div>
                <section>
                  <h3 className="text-xs text-muted">养成记忆库</h3>
                  <p className="mt-1 text-[11px] text-pretty text-muted">
                    每次群聊都会涨一点亲密度，也会记住你说的喜好、称呼和近况；记忆跨群共享，聊得越久越熟。也可以手动给某个 AI 记一句。
                  </p>
                  <div className="mt-3 space-y-2 rounded-2xl border border-white/8 bg-white/5 p-3">
                    <p className="text-xs text-muted">手动加一条记忆（选 AI + 写一句）</p>
                    <div className="flex gap-2">
                      <select
                        value={memoryApp}
                        onChange={(event) => setMemoryApp(event.target.value)}
                        className="h-10 w-32 shrink-0 rounded-2xl border border-white/8 bg-white/6 px-2 text-xs text-paper outline-none"
                      >
                        {[...APPS, ...customApps].map((app) => (
                          <option key={app.id} value={app.id} className="bg-ink">
                            {app.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={memoryKind}
                        onChange={(event) => setMemoryKind(event.target.value as MemoryKind)}
                        className="h-10 w-24 shrink-0 rounded-2xl border border-white/8 bg-white/6 px-2 text-xs text-paper outline-none"
                      >
                        <option value="like" className="bg-ink">喜好</option>
                        <option value="dislike" className="bg-ink">不喜欢</option>
                        <option value="nickname" className="bg-ink">称呼</option>
                        <option value="fact" className="bg-ink">近况</option>
                        <option value="promise" className="bg-ink">约定</option>
                      </select>
                      <input
                        value={memoryDraft}
                        maxLength={40}
                        placeholder="比如：喜欢听周杰伦"
                        onChange={(event) => setMemoryDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") submitMemory();
                        }}
                        className="h-10 min-w-0 flex-1 rounded-2xl border border-white/8 bg-white/6 px-3 text-xs text-paper outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={submitMemory}
                      disabled={!memoryDraft.trim()}
                      className="btn-accent h-9 w-full rounded-full text-xs disabled:opacity-40"
                    >
                      记到它的记忆库里
                    </button>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {[...APPS, ...customApps].map((app) => {
                      const memory = memories[app.id] ?? emptyMemory();
                      const lv = levelOf(memory.exp);
                      return (
                        <li key={app.id} className="rounded-2xl border border-white/8 bg-white/5 px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="app-icon grid h-10 w-10 shrink-0 place-items-center overflow-hidden font-display text-sm">
                              {"avatar" in app && app.avatar ? (
                                <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                              ) : (
                                app.name.slice(0, 1)
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm text-paper">{app.name}</span>
                                <span className="shrink-0 text-[11px] text-amber">Lv.{lv.level} · {lv.name}</span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                                <div className="h-full rounded-full bg-amber" style={{ width: `${Math.round(lv.progress * 100)}%` }} />
                              </div>
                              <div className="mt-1 text-[11px] text-muted">
                                亲密度 {memory.exp}
                                {lv.next !== null ? ` · 还差 ${lv.toNext} 升级` : " · 已满级"} · 一起聊过 {memory.rounds} 轮
                              </div>
                            </div>
                          </div>
                          {memory.memories.length ? (
                            <>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {[...memory.memories]
                                  .sort((a, b) => b.at - a.at)
                                  .map((item) => (
                                    <span key={item.id} className="inline-flex items-center gap-1 rounded-full bg-white/8 py-1 pl-2.5 pr-1 text-[11px] text-paper">
                                      <span>{item.text}</span>
                                      {item.hits > 1 ? <span className="text-muted">×{item.hits}</span> : null}
                                      <button
                                        type="button"
                                        aria-label={`忘掉：${item.text}`}
                                        onClick={() => removeMemory(app.id, item.id)}
                                        className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper"
                                      >
                                        <X className="size-3" aria-hidden />
                                      </button>
                                    </span>
                                  ))}
                              </div>
                              <button
                                type="button"
                                onClick={() => clearMemories(app.id)}
                                className="mt-1.5 text-[11px] text-muted underline-offset-2 hover:underline"
                              >
                                忘掉它的全部记忆
                              </button>
                            </>
                          ) : (
                            <p className="mt-1.5 text-[11px] text-muted">还没记住什么，多聊几句它就记住你了。</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            )}

            {tab === "api" && (
              <div>
                <section>
                  <h3 className="text-xs text-muted">外接接口（{apis.length}/{MAX_APIS}）</h3>
                  <p className="mt-1 text-[11px] text-pretty text-muted">
                    接任意 HTTP 接口：在群里发「<span className="text-amber">/接口名 参数</span>」就能调用，返回内容会发到群里。支持在地址/请求头/请求体里用 {"{input}"} 占位符替换参数。请求由服务端转发，绕开跨域限制。
                  </p>

                  {apis.length > 0 && (
                    <ul className="mt-2 space-y-1.5">
                      {apis.map((api) => (
                        <li
                          key={api.id}
                          className={`flex items-start gap-2 rounded-2xl border px-3 py-2 ${
                            api.enabled ? "border-white/8 bg-white/6" : "border-white/6 bg-white/3 opacity-55"
                          }`}
                        >
                          <span className="app-icon grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm">{"{}"}</span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm text-paper">/{api.name}</span>
                              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-muted">{api.method}</span>
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {api.desc || api.url}
                            </span>
                          </span>
                          <button
                            type="button"
                            aria-label={api.enabled ? `停用 ${api.name}` : `启用 ${api.name}`}
                            onClick={() => toggleApi(api.id)}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
                            title={api.enabled ? "停用" : "启用"}
                          >
                            {api.enabled ? <Check className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                          </button>
                          <button
                            type="button"
                            aria-label={`编辑 ${api.name}`}
                            onClick={() => startEditApi(api)}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${api.name}`}
                            onClick={() => removeApi(api.id)}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 space-y-2 rounded-2xl border border-white/8 bg-white/5 p-3">
                    <p className="text-xs text-muted">{editingApiId ? "编辑接口" : "新增接口"}</p>
                    <div className="flex gap-2">
                      <input
                        value={apiDraft.name}
                        maxLength={16}
                        placeholder="触发名，如 翻译（群里用 /翻译）"
                        aria-label="接口触发名"
                        onChange={(event) => setApiDraft({ ...apiDraft, name: event.target.value })}
                        className="h-11 min-w-0 flex-1 rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                      />
                      <select
                        value={apiDraft.method}
                        aria-label="请求方式"
                        onChange={(event) => setApiDraft({ ...apiDraft, method: event.target.value as ApiMethod })}
                        className="h-11 w-24 shrink-0 rounded-2xl border border-white/8 bg-white/6 px-2 text-sm text-paper outline-none"
                      >
                        {METHODS.map((method) => (
                          <option key={method} value={method} className="bg-ink">{method}</option>
                        ))}
                      </select>
                    </div>
                    <input
                      value={apiDraft.url}
                      placeholder="接口地址，如 https://api.example.com/q?text={input}"
                      aria-label="接口地址"
                      onChange={(event) => setApiDraft({ ...apiDraft, url: event.target.value })}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <input
                      value={apiDraft.desc}
                      maxLength={60}
                      placeholder="说明（可选），如：把中文翻成英文"
                      aria-label="接口说明"
                      onChange={(event) => setApiDraft({ ...apiDraft, desc: event.target.value })}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <textarea
                      value={apiDraft.headers}
                      placeholder="请求头（可选），一行一个：&#10;Authorization: Bearer xxx&#10;Content-Type: application/json"
                      aria-label="请求头"
                      rows={2}
                      onChange={(event) => setApiDraft({ ...apiDraft, headers: event.target.value })}
                      className="w-full rounded-2xl border border-white/8 bg-white/6 px-3 py-2 text-xs text-paper outline-none"
                    />
                    {apiDraft.method !== "GET" && (
                      <textarea
                        value={apiDraft.body}
                        placeholder={'请求体模板（可选），如：{"q": "{input}"}'}
                        aria-label="请求体模板"
                        rows={2}
                        onChange={(event) => setApiDraft({ ...apiDraft, body: event.target.value })}
                        className="w-full rounded-2xl border border-white/8 bg-white/6 px-3 py-2 text-xs text-paper outline-none"
                      />
                    )}
                    <input
                      value={apiDraft.resultPath}
                      maxLength={80}
                      placeholder="取返回里的哪个字段（可选），如 data.answer"
                      aria-label="返回字段路径"
                      onChange={(event) => setApiDraft({ ...apiDraft, resultPath: event.target.value })}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={submitApi}
                        disabled={!canSubmitApi}
                        className="btn-accent flex h-11 flex-1 items-center justify-center gap-1 rounded-2xl text-sm disabled:opacity-40"
                      >
                        {editingApiId ? <Check className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                        {editingApiId ? "保存修改" : "加上这个接口"}
                      </button>
                      {editingApiId ? (
                        <button
                          type="button"
                          onClick={resetApiForm}
                          className="h-11 shrink-0 rounded-2xl border border-white/12 px-3 text-sm text-muted"
                        >
                          取消
                        </button>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-pretty text-muted">
                      占位符：{"{input}"} 是参数全文，{"{arg1}"}{"{arg2}"} 是空格分开的第几个词。GET 会自动编码参数。
                    </p>
                  </div>
                </section>
              </div>
            )}

            {tab === "update" && (
              <div>
                <section>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs text-muted">版本更新</h3>
                    <button
                      type="button"
                      onClick={() => onOpenAnnouncement?.()}
                      className="text-xs text-amber underline-offset-2 hover:underline"
                    >
                      查看更新公告
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-white/8 bg-white/6 px-3 py-2">
                    <span className="min-w-0 flex-1 text-xs text-pretty text-muted">
                      当前版本：<span className="text-paper">{versionLabel}</span>
                      {versionMsg ? (
                        <span className="mt-1 block text-paper">{versionMsg}</span>
                      ) : null}
                      {latestInfo ? (
                        <span className="mt-1 block text-[11px] text-muted">
                          线上最新：v{latestInfo.versionName}（{latestInfo.versionCode}）
                          {latestInfo.webVersion ? ` · 内容 ${latestInfo.webVersion}` : ""}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => void checkForUpdate()}
                      className="h-9 shrink-0 rounded-full bg-white/10 px-3 text-xs text-paper"
                    >
                      检查更新
                    </button>
                  </div>
                  {refreshNeeded ? (
                    <button
                      type="button"
                      onClick={refreshToLatestContent}
                      className="btn-accent mt-2 h-10 w-full rounded-full text-xs"
                    >
                      刷新页面
                    </button>
                  ) : null}
                  {downloadUrl ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={directUpdate}
                        disabled={updateBusy}
                        className="btn-accent h-10 min-w-0 flex-1 rounded-full px-3 text-xs disabled:opacity-50"
                      >
                        {isLegacyInstaller(updateCode) || !native?.startUpdate
                          ? "下载新版安装包"
                          : updateBusy
                            ? "更新中…"
                            : "立即更新"}
                      </button>
                      {!(isLegacyInstaller(updateCode) || !native?.startUpdate) && (
                        <button
                          type="button"
                          onClick={() => openApkInBrowser(downloadUrl)}
                          className="h-10 shrink-0 rounded-full border border-white/15 px-3 text-xs text-paper"
                        >
                          浏览器下载
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(downloadUrl).catch(() => {});
                        }}
                        className="h-10 shrink-0 rounded-full border border-white/15 px-3 text-xs text-paper"
                      >
                        复制链接
                      </button>
                    </div>
                  ) : null}
                  <p className="mt-2 text-xs text-pretty text-muted">
                    检测到新版本后可直接在这里点「立即更新」下载并安装；页面顶部也会同步弹出提示条。当前内容版本：{CURRENT_WEB_VERSION}。
                  </p>
                </section>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
