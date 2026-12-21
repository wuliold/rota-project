import * as Dialog from "@radix-ui/react-dialog";
import { AtSign, Download, ImagePlus, Info, Menu, MoreHorizontal, Play, Send, Settings, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lookupApp, type AppId, type CustomApp } from "@/data/apps";
import { type ReplyInput, type ReplyLine, type ReplyResult } from "@/lib/group-reply";
import type { CloudFallbackReason } from "@/lib/group-prompt";
import { cloudReplyToGroup } from "@/lib/cloud-reply";
import { DAILY_CAP, todayKey, useActiveThread, useGroup } from "@/lib/group-store";
import { nicknameFrom } from "@/lib/memory";
import { extractKeywords } from "@/lib/topics";
import { applyAppearance } from "@/lib/theme";
import { compressImage } from "@/lib/image";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { AppBackdrop } from "@/components/app-backdrop";
import { UpdateBanner } from "@/components/update-banner";
import { Sidebar } from "@/components/sidebar";
import { SettingsDialog, type SettingsTabId } from "@/components/settings-dialog";
import { AccountDialog } from "@/components/account-dialog";
import { GroupInfoDialog } from "@/components/group-info-dialog";
import { AnnouncementDialog, shouldShowAnnouncement } from "@/components/announcement-dialog";
import { useAccount } from "@/lib/account-store";
import {
  matchApiCommand,
  renderTemplate,
  useCustomApis,
  type CustomApi,
} from "@/lib/custom-apis";

const NO_MEMBERS: AppId[] = [];
const NO_PROMPTS: string[] = [];

function chatUrl(): string {
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return `${prefix ?? ""}/api/chat`;
}

function postChat(body: unknown): Promise<ReplyResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", chatUrl());
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.timeout = 30000;
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText) as ReplyResult);
      } catch {
        reject(new Error("bad json"));
      }
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("timeout"));
    xhr.send(JSON.stringify(body));
  });
}

/**
 * 群聊回复主链路：思考层直接走浏览器端云端大模型（SDK 流式，真思考）；
 * 云端限流/不可用时才退回服务端（xAI Key → 本地引擎），并记下原因给界面提示。
 */
async function requestReply(body: ReplyInput): Promise<ReplyResult> {
  const cloud = await cloudReplyToGroup(body);
  if (cloud.status === "ok") return { ok: true, lines: cloud.lines, via: "cloud" };
  if (cloud.reason === "bad_input") {
    const message = !body.text && !body.auto && !body.free ? "先写一句再发。" : "群里还没有 App。先从手机里拉一个进来。";
    return { ok: false, error: message };
  }
  const result = await postChat(body);
  if (result.ok) return { ...result, fallbackReason: cloud.reason };
  return result;
}

/** 云端思考没成功、退回兜底时，给用户一句明确提示（不刷屏，只在手动发言时提示） */
function cloudFallbackHint(reason: CloudFallbackReason | undefined): string | null {
  if (!reason) return null;
  if (reason === "rate_limited") return "云端大模型正在限流，这轮先用兜底回复，稍后再试会更聪明。";
  if (reason === "quota") return "云端大模型额度用完了，去 WorkBuddy 控制台看看额度，这轮先用兜底回复。";
  if (reason === "login_required") return "云端大模型需要登录后用，这轮先用兜底回复。";
  if (reason === "disabled") return "云端大模型功能没打开，这轮先用兜底回复。";
  if (reason === "no_model") return "云端没有可用模型，这轮先用兜底回复。";
  return null;
}

function externalUrl(): string {
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return `${prefix ?? ""}/api/external`;
}

/** 解析「Key: Value」多行文本为请求头对象 */
function parseHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const index = line.indexOf(":");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    if (key && value) out[key] = value;
  }
  return out;
}

/** 调用用户在设置里配的外接接口 */
async function callApi(
  api: CustomApi,
  input: string,
  args: string[],
): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    const response = await fetch(externalUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: renderTemplate(api.url, encodeURIComponent(input), args.map(encodeURIComponent)),
        method: api.method,
        headers: parseHeaders(renderTemplate(api.headers, input, args)),
        body: api.body ? renderTemplate(api.body, input, args) : undefined,
        resultPath: api.resultPath,
      }),
    });
    return (await response.json()) as { ok: boolean; text?: string; error?: string };
  } catch {
    return { ok: false, error: "接口没连上，检查一下网络" };
  }
}

function clock(at: number): string {
  const date = new Date(at);
  return `${`${date.getHours()}`.padStart(2, "0")}:${`${date.getMinutes()}`.padStart(2, "0")}`;
}

/** 取图片平均色，供识图无 Key 兜底用 */
function averageColor(dataUrl: string): Promise<[number, number, number]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve([200, 200, 200]);
        ctx.drawImage(img, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i]!; g += data[i + 1]!; b += data[i + 2]!; n += 1;
        }
        resolve([Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
      } catch {
        resolve([200, 200, 200]);
      }
    };
    img.onerror = () => resolve([200, 200, 200]);
    img.src = dataUrl;
  });
}

function appsPayload(ids: AppId[], customApps: CustomApp[]) {
  return ids
    .map((id) => {
      const app = lookupApp(id, customApps);
      if (!app) return null;
      const persona = "persona" in app ? app.persona : "";
      return {
        id: app.id,
        name: app.name,
        voice: [persona, app.voice].filter(Boolean).join("；"),
      };
    })
    .filter((app): app is { id: string; name: string; voice: string } => app !== null);
}

/** 把当前群成员各自的记忆（跨群共享）带给服务端，回复时才能想起旧事 */
function memoryPayload(ids: AppId[], memories: Record<string, { memories: { text: string; at: number; hits: number }[] }>) {
  const out: Record<string, string[]> = {};
  for (const id of ids) {
    const list = memories[id]?.memories ?? [];
    if (!list.length) continue;
    out[id] = [...list]
      .sort((a, b) => b.hits * 1000 + b.at - (a.hits * 1000 + a.at))
      .slice(0, 8)
      .map((item) => item.text);
  }
  return out;
}

export function GroupApp() {
  const thread = useActiveThread();
  const memberIds = thread?.memberIds ?? NO_MEMBERS;
  const messages = thread?.messages ?? [];
  const groupName = thread?.name ?? "AI 小群";
  const rounds = thread?.rounds ?? 0;
  const roundsDate = thread?.roundsDate ?? "";
  const topics = thread?.topics ?? [];

  const push = useGroup((state) => state.push);
  const markRound = useGroup((state) => state.markRound);
  const rename = useGroup((state) => state.rename);
  const rememberTopics = useGroup((state) => state.rememberTopics);
  const autoReply = useGroup((state) => state.autoReply);
  const customApps = useGroup((state) => state.customApps);
  const quickPrompts = useGroup((state) => state.quickPrompts);
  const appearance = useGroup((state) => state.appearance);
  const backgroundImage = useGroup((state) => state.backgroundImage);
  const customApis = useCustomApis((state) => state.apis);

  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<AppId[]>([]);
  const [busyThreadId, setBusyThreadId] = useState<string | null>(null);
  const [typingState, setTypingState] = useState<{ threadId: string; text: string } | null>(null);
  // 等待回复/正在打字都按会话隔离：切到别的群聊时不会串台
  const pending = Boolean(thread && busyThreadId === thread.id);
  const typing = typingState && typingState.threadId === thread?.id ? typingState.text : null;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(groupName);
  const [dropHot, setDropHot] = useState(false);
  // 自由聊默认常开：进群即自己接话、自己开话题，切群也不打断
  const [freeChat, setFreeChat] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("look");
  const [accountOpen, setAccountOpen] = useState(false);
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [visionBusy, setVisionBusy] = useState(false);
  const visionInputRef = useRef<HTMLInputElement>(null);
  const accountStatus = useAccount((state) => state.status);
  const accountCallName = useAccount((state) => state.profile.callName);
  const [mentionOpen, setMentionOpen] = useState(false);

  const dragDepth = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const autoCountRef = useRef(0);
  /** 用户刚说过话的时间：这段时间内先让群友回用户，不急着自由聊 */
  const lastUserAtRef = useRef(0);
  /** 上次提示「云端限流，先用兜底」的时间：两分钟内不重复提示 */
  const fallbackHintAtRef = useRef(0);

  useEffect(() => {
    void useGroup.persist.rehydrate();
    setReady(true);
    // 新版本首次打开时自动弹一次更新公告
    try {
      if (shouldShowAnnouncement()) {
        window.setTimeout(() => setAnnouncementOpen(true), 600);
      }
    } catch {
      // localStorage 不可用时跳过自动弹窗
    }
  }, []);

  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    if (!editing) setTitle(groupName);
  }, [editing, groupName]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, typing]);

  const members = memberIds.map((id) => lookupApp(id, customApps)).filter((app) => app !== undefined);
  const talked = messages.some((message) => message.kind !== "system");
  const blocked = roundsDate !== "" && roundsDate === todayKey() && rounds >= DAILY_CAP;

  function setTypingFor(id: string, text: string | null) {
    setTypingState((prev) => {
      if (text === null) return prev && prev.threadId === id ? null : prev;
      return { threadId: id, text };
    });
  }

  function resetTransient() {
    // 自由聊保持常开，切群时不打断
    setPicked([]);
    setEditing(false);
    setMentionOpen(false);
    setMoreOpen(false);
    setDraft("");
  }

  function togglePick(id: AppId) {
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function saveTitle() {
    rename(title);
    setEditing(false);
  }

  function pickTopic(word: string) {
    setDraft(`刚才说的${word}`);
    setMenuOpen(false);
    fieldRef.current?.focus();
  }

  function historyOf(includeLatest: boolean) {
    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    const rows = (active?.messages ?? [])
      .filter(
        (message) =>
          message.kind === "user" ||
          message.kind === "ai" ||
          message.kind === "sticker" ||
          message.kind === "vision",
      )
      .map((message) => {
        if (message.kind === "user") return { who: "user", text: message.text };
        if (message.kind === "ai") return { who: message.who, text: message.text };
        if (message.kind === "vision") {
          return { who: "user", text: `[发了一张图：${message.caption}]${message.comment ? ` ${message.comment}` : ""}` };
        }
        return { who: message.who, text: `[表情包]${message.caption || message.alt}` };
      });
    return includeLatest ? rows.slice(-12) : rows.slice(-13, -1);
  }

  function pushLine(line: ReplyLine) {
    if (line.sticker) {
      push({
        kind: "sticker",
        who: line.who,
        image: line.sticker.image,
        alt: line.sticker.alt,
        caption: line.text.slice(0, 24),
      });
      if (line.text) rememberTopics(extractKeywords(line.text));
      return;
    }
    push({ kind: "ai", who: line.who, text: line.text });
    rememberTopics(extractKeywords(line.text));
  }

  /** 识图：选一张图 → 看懂内容 → 配一张合适的表情包 → 让群友据此接话 */
  async function onPickImage(file: File) {
    if (visionBusy) return;
    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    if (!active) return;
    if (!active.memberIds.length) {
      push({ kind: "system", text: "群里还没有 App，先拉一个进来再发图。" });
      return;
    }
    const threadId = active.id;
    setVisionBusy(true);
    try {
      // 压缩到小图：既够识别，也避免撑爆本地存储
      const image = await compressImage(file, 640, 0.72);
      const avg = await averageColor(image);
      const caption = draft.trim();
      const res = await fetch(chatUrl().replace(/\/api\/chat$/, "/api/vision"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, avg, text: caption, who: active.name }),
        signal: AbortSignal.timeout(30000),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        caption?: string;
        comment?: string;
        mood?: string;
        vision?: boolean;
      };
      if (!data.ok) throw new Error("识图失败");
      const mood = data.mood ?? "开心";

      // 按情绪配一张表情包（优先当前群友的专属表情包，失败回退到 emoji 图）
      let sticker = "";
      const stickerWho = active.memberIds[0];
      try {
        const sr = await fetch(
          `/api/sticker?q=${encodeURIComponent(mood)}${stickerWho ? `&persona=${encodeURIComponent(stickerWho)}` : ""}`,
        );
        const sj = (await sr.json()) as { ok?: boolean; sticker?: { image?: string } };
        sticker = sj.sticker?.image ?? `/api/sticker?e=${encodeURIComponent("✨")}&t=${encodeURIComponent(mood)}`;
      } catch {
        sticker = `/api/sticker?e=${encodeURIComponent("✨")}&t=${encodeURIComponent(mood)}`;
      }

      if (useGroup.getState().activeId !== threadId) return;
      push({
        kind: "vision",
        image,
        caption: data.caption ?? "一张图",
        comment: data.comment ?? "这图有点东西",
        sticker,
        vision: data.vision === true,
      });
      setDraft("");
      rememberTopics(extractKeywords(`${data.caption ?? ""} ${data.comment ?? ""}`));

      // 让群友看着图接一句（用识别结果当话题）
      setBusyThreadId(threadId);
      setTypingFor(threadId, "看图说话中");
      const history = historyOf(false);
      const fresh = useGroup.getState().threads.find((item) => item.id === threadId);
      const result = await requestReply({
        threadId,
        groupName: active.name,
        memberIds: active.memberIds,
        mentionIds: [],
        history,
        text: `看图说话：${data.caption ?? "一张图"}。${data.comment ?? ""}`,
        auto: true,
        stickers: true,
        topics: (fresh?.topics ?? []).map((topic) => topic.word),
        apps: appsPayload(active.memberIds, state.customApps),
        memoryByApp: memoryPayload(active.memberIds, state.memories),
        nickname: nicknameFrom(state.memories) || useAccount.getState().profile.callName,
      });
      if (useGroup.getState().activeId !== threadId) return;
      if (result.ok) {
        for (const line of result.lines.slice(0, 2)) {
          if (useGroup.getState().activeId !== threadId) return;
          await new Promise((resolve) => setTimeout(resolve, 360));
          pushLine(line);
        }
      }
    } catch {
      if (useGroup.getState().activeId === threadId) {
        push({ kind: "system", text: "这张图没看清，换一张试试。" });
      }
    } finally {
      setVisionBusy(false);
      setBusyThreadId((prev) => (prev === threadId ? null : prev));
      setTypingFor(threadId, null);
    }
  }

  async function send(next?: string) {
    const raw = (next ?? draft).trim();
    if (!raw || pending) return;

    // 外接接口：/接口名 参数 → 调用后把结果发到群里
    const apiCommand = matchApiCommand(raw, customApis);
    if (apiCommand) {
      setDraft("");
      push({ kind: "user", text: raw });
      const targetThreadId = useGroup.getState().activeId;
      setBusyThreadId(targetThreadId);
      setTypingFor(targetThreadId, `${apiCommand.api.name} 正在调用接口`);
      try {
        const result = await callApi(apiCommand.api, apiCommand.input, apiCommand.args);
        if (useGroup.getState().activeId !== targetThreadId) return;
        if (result.ok) {
          push({ kind: "system", text: `【${apiCommand.api.name}】${result.text}` });
        } else {
          push({ kind: "system", text: `【${apiCommand.api.name}】调用失败：${result.error ?? "未知错误"}` });
        }
      } finally {
        if (useGroup.getState().activeId === targetThreadId) {
          setBusyThreadId((prev) => (prev === targetThreadId ? null : prev));
          setTypingFor(targetThreadId, null);
        }
      }
      return;
    }

    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    if (!active) return;
    const threadId = active.id;
    const day = todayKey();
    const used = active.roundsDate === day ? active.rounds : 0;
    if (!active.memberIds.length) {
      push({ kind: "system", text: "群里还没有 App。先从侧边栏里拉一个进来。" });
      return;
    }
    if (used >= DAILY_CAP) {
      push({ kind: "system", text: "今天聊得够多了，明天再拉它们说话。" });
      return;
    }

    const activePicks = picked.filter((id) => active.memberIds.includes(id));
    let shown = raw;
    for (const id of activePicks) {
      const name = lookupApp(id, state.customApps)?.name;
      if (name && !shown.includes(`@${name}`)) shown = `@${name} ${shown}`;
    }
    const mentionIds = active.memberIds.filter((id) => {
      const name = lookupApp(id, state.customApps)?.name;
      return Boolean(name && shown.includes(`@${name}`));
    });

    push({ kind: "user", text: shown });
    rememberTopics(extractKeywords(shown));
    lastUserAtRef.current = Date.now();
    autoCountRef.current = 0;
    setDraft("");
    setPicked([]);
    setMentionOpen(false);
    setBusyThreadId(threadId);
    setTypingFor(threadId, "有人在打字");

    const history = historyOf(false);
    const fresh = useGroup.getState().threads.find((item) => item.id === threadId);

    try {
      const result = await requestReply({
        threadId,
        groupName: active.name,
        memberIds: active.memberIds,
        mentionIds,
        history,
        text: shown,
        auto: false,
        stickers: true,
        topics: (fresh?.topics ?? []).map((topic) => topic.word),
        apps: appsPayload(active.memberIds, state.customApps),
        memoryByApp: memoryPayload(active.memberIds, state.memories),
        nickname: nicknameFrom(state.memories) || useAccount.getState().profile.callName,
      });
      if (useGroup.getState().activeId !== threadId) return;
      if (!result.ok) {
        push({ kind: "system", text: result.error });
        return;
      }
      const hint = result.via !== "cloud" ? cloudFallbackHint(result.fallbackReason) : null;
      if (hint && Date.now() - fallbackHintAtRef.current > 120_000) {
        fallbackHintAtRef.current = Date.now();
        push({ kind: "system", text: hint });
      }
      for (let index = 0; index < result.lines.length; index += 1) {
        const line = result.lines[index]!;
        if (useGroup.getState().activeId !== threadId) return;
        setTypingFor(
          threadId,
          `${lookupApp(line.who, state.customApps)?.name ?? "App"}${
            line.sticker ? "正在翻表情包" : "正在打字"
          }`,
        );
        await new Promise((resolve) => setTimeout(resolve, index === 0 ? 280 : 520));
        if (useGroup.getState().activeId !== threadId) return;
        pushLine(line);
      }
      // 养成：涨亲密度 + 从用户这句话里记住新东西（跨群共享）
      useGroup.getState().recordChat({
        memberIds: active.memberIds,
        responderIds: result.lines.map((line) => line.who),
        mentionIds,
        text: shown,
        threadId,
        threadName: active.name,
      });
      useAccount.getState().scheduleMemorySync();
      markRound(day);
    } catch {
      if (useGroup.getState().activeId === threadId) {
        push({ kind: "system", text: "网络断了一下，再发一次试试。" });
      }
    } finally {
      setBusyThreadId((prev) => (prev === threadId ? null : prev));
      setTypingFor(threadId, null);
    }
  }

  async function autoRound() {
    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    if (!active || !state.autoReply || !active.memberIds.length) return;
    const threadId = active.id;
    const day = todayKey();
    const used = active.roundsDate === day ? active.rounds : 0;
    if (used >= DAILY_CAP) return;
    setBusyThreadId(threadId);
    setTypingFor(threadId, "有人在打字");
    try {
      const result = await requestReply({
        threadId,
        groupName: active.name,
        memberIds: active.memberIds,
        mentionIds: [],
        history: historyOf(true),
        text: "",
        auto: true,
        stickers: true,
        topics: active.topics.map((topic) => topic.word),
        apps: appsPayload(active.memberIds, state.customApps),
        memoryByApp: memoryPayload(active.memberIds, state.memories),
        nickname: nicknameFrom(state.memories) || useAccount.getState().profile.callName,
      });
      if (useGroup.getState().activeId !== threadId) return;
      if (!result.ok) return;
      const line = result.lines[0];
      if (!line) return;
      setTypingFor(
        threadId,
        `${lookupApp(line.who, state.customApps)?.name ?? "App"}${
          line.sticker ? "正在翻表情包" : "正在打字"
        }`,
      );
      await new Promise((resolve) => setTimeout(resolve, 420));
      if (useGroup.getState().activeId !== threadId) return;
      pushLine(line);
      useGroup.getState().recordChat({
        memberIds: active.memberIds,
        responderIds: [line.who],
        mentionIds: [],
        text: "",
        threadId,
        threadName: active.name,
      });
      useAccount.getState().scheduleMemorySync();
      markRound(day);
      autoCountRef.current += 1;
    } catch {
      // 自动接话失败就安静跳过，不打扰用户。
    } finally {
      setBusyThreadId((prev) => (prev === threadId ? null : prev));
      setTypingFor(threadId, null);
    }
  }

  async function freeRound() {
    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    if (!active || !active.memberIds.length) return;
    // 用户刚说完话：先等群友回完、给用户留出接话的空档，别自顾自接着聊
    const lastMessage = active.messages[active.messages.length - 1];
    if (lastMessage?.kind === "user") return;
    if (Date.now() - lastUserAtRef.current < 20000) return;
    const threadId = active.id;
    setBusyThreadId(threadId);
    setTypingFor(threadId, "有人在打字");
    try {
      const result = await requestReply({
        threadId,
        groupName: active.name,
        memberIds: active.memberIds,
        mentionIds: [],
        history: historyOf(true),
        text: "",
        auto: false,
        free: true,
        stickers: true,
        topics: active.topics.map((topic) => topic.word),
        apps: appsPayload(active.memberIds, state.customApps),
        memoryByApp: memoryPayload(active.memberIds, state.memories),
        nickname: nicknameFrom(state.memories) || useAccount.getState().profile.callName,
      });
      if (useGroup.getState().activeId !== threadId) return;
      if (!result.ok) return;
      const line = result.lines[0];
      if (!line) return;
      setTypingFor(
        threadId,
        `${lookupApp(line.who, state.customApps)?.name ?? "App"}${
          line.sticker ? "正在翻表情包" : "正在打字"
        }`,
      );
      await new Promise((resolve) => setTimeout(resolve, 420));
      if (useGroup.getState().activeId !== threadId) return;
      pushLine(line);
      useGroup.getState().recordChat({
        memberIds: active.memberIds,
        responderIds: [line.who],
        mentionIds: [],
        text: "",
        threadId,
        threadName: active.name,
      });
      useAccount.getState().scheduleMemorySync();
    } catch {
      // 自由聊失败就安静跳过
    } finally {
      setBusyThreadId((prev) => (prev === threadId ? null : prev));
      setTypingFor(threadId, null);
    }
  }

  function exportChat() {
    const state = useGroup.getState();
    const active = state.threads.find((item) => item.id === state.activeId);
    if (!active) return;
    const lines: string[] = [];
    lines.push(`${active.name} · Rota 群聊记录`);
    lines.push(`导出时间：${new Date().toLocaleString("zh-CN")}`);
    lines.push("");
    for (const message of active.messages) {
      if (message.kind === "system") continue;
      const when = new Date(message.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
      if (message.kind === "user") {
        lines.push(`[${when}] 我：${message.text}`);
      } else if (message.kind === "sticker") {
        const name = lookupApp(message.who, state.customApps)?.name ?? message.who;
        lines.push(`[${when}] ${name}：[表情包]${message.caption ? ` ${message.caption}` : ""}`);
      } else if (message.kind === "vision") {
        lines.push(`[${when}] 我：[图片]${message.caption} · ${message.comment}`);
      } else {
        const name = lookupApp(message.who, state.customApps)?.name ?? message.who;
        lines.push(`[${when}] ${name}：${message.text}`);
      }
    }
    const text = lines.join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${active.name}-聊天记录.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    if (!ready || !autoReply || freeChat || pending || blocked || !members.length || !talked) return;
    if (autoCountRef.current >= 2) return;
    if (Date.now() - lastUserAtRef.current < 20000) return;
    const last = messages[messages.length - 1];
    if (!last || (last.kind !== "ai" && last.kind !== "sticker")) return;
    const timer = window.setTimeout(
      () => {
        if (document.visibilityState === "hidden") return;
        void autoRound();
      },
      11000 + Math.random() * 7000,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, autoReply, freeChat, pending, blocked, messages, members.length, talked]);

  useEffect(() => {
    if (!freeChat || !ready || pending || !members.length) return;
    if (draft.trim()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const timer = window.setTimeout(
      () => {
        void freeRound();
      },
      3200 + Math.random() * 3600,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeChat, ready, pending, members.length, messages.length, draft]);

  useEffect(() => {
    void useAccount.getState().init();
  }, []);

  return (
    <div className="relative flex h-dvh overflow-hidden bg-ink text-paper">
      <AppBackdrop image={backgroundImage} />
      <aside className="relative hidden w-80 shrink-0 border-r border-white/10 glass md:flex md:flex-col">
        <Sidebar
          onOpenSettings={() => {
            setSettingsTab("look");
            setSettingsOpen(true);
          }}
          onOpenAccount={() => setAccountOpen(true)}
          onAddCustomApp={() => {
            setSettingsTab("persona");
            setSettingsOpen(true);
          }}
          onPickTopic={pickTopic}
          onThreadChange={resetTransient}
        />
      </aside>
      <main
        className="relative flex min-w-0 flex-1 flex-col"
        onDragEnter={(event) => {
          if (!event.dataTransfer.types.includes("application/x-jiqun")) return;
          event.preventDefault();
          dragDepth.current += 1;
          setDropHot(true);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("application/x-jiqun")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={() => {
          dragDepth.current -= 1;
          if (dragDepth.current <= 0) {
            dragDepth.current = 0;
            setDropHot(false);
          }
        }}
        onDrop={(event) => {
          const id = event.dataTransfer.getData("application/x-jiqun") || event.dataTransfer.getData("text/plain");
          if (id) useGroup.getState().pull(id);
          dragDepth.current = 0;
          setDropHot(false);
          event.preventDefault();
        }}
      >
        {dropHot && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-ink/80">
            <p className="rounded-full bg-amber px-5 py-3 text-amber-ink">松手，拉进群</p>
          </div>
        )}
        <header className="relative z-30 flex h-14 items-center gap-2 border-b border-white/10 bg-ink/25 px-3 backdrop-blur-md md:h-16 md:px-4">
          <button
            type="button"
            aria-label="打开侧边栏"
            onClick={() => setMenuOpen(true)}
            className="glass-soft grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 text-paper md:hidden"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            {editing ? (
              <input
                className="h-7 w-full bg-transparent font-display text-base text-paper outline-none md:text-lg"
                value={title}
                maxLength={16}
                aria-label="群名"
                autoFocus
                onChange={(event) => setTitle(event.target.value)}
                onBlur={saveTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") saveTitle();
                  if (event.key === "Escape") setEditing(false);
                }}
              />
            ) : (
              <button
                type="button"
                className="mt-0.5 block max-w-full truncate font-display text-base leading-tight md:text-lg"
                onClick={() => setEditing(true)}
              >
                {groupName}
              </button>
            )}
          </div>
          <button
            type="button"
            aria-pressed={freeChat}
            aria-label={freeChat ? "停止自由聊" : "自由聊"}
            onClick={() => setFreeChat((value) => !value)}
            disabled={!members.length}
            className={`flex h-10 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs transition disabled:opacity-40 md:h-11 md:px-3 md:text-sm ${
              freeChat ? "btn-accent live-pulse" : "glass-soft border border-white/15 text-paper"
            }`}
          >
            {freeChat ? (
              <Square className="size-3.5" aria-hidden />
            ) : (
              <Play className="size-3.5 text-amber" aria-hidden />
            )}
            <span className="whitespace-nowrap">{freeChat ? "停止" : "自由聊"}</span>
          </button>
          <button
            type="button"
            aria-label="更多"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            onClick={() => setMoreOpen((value) => !value)}
            className={`glass-soft grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 text-paper md:hidden ${
              moreOpen ? "border-amber/60 text-amber" : ""
            }`}
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              aria-label="群资料"
              onClick={() => setGroupInfoOpen(true)}
              className="glass-soft grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/10 text-paper"
            >
              <Info className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="设置"
              onClick={() => {
                setSettingsTab("look");
                setSettingsOpen(true);
              }}
              className="glass-soft grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/10 text-paper"
            >
              <Settings className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="导出聊天记录"
              onClick={exportChat}
              className="glass-soft grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/10 text-paper"
            >
              <Download className="size-4" aria-hidden />
            </button>
          </div>
          {moreOpen && (
            <>
              <button
                type="button"
                aria-label="收起菜单"
                className="fixed inset-0 z-30 cursor-default md:hidden"
                onClick={() => setMoreOpen(false)}
              />
              <div
                role="menu"
                className="absolute top-[calc(100%+6px)] right-3 z-50 w-44 overflow-hidden rounded-2xl border border-white/15 bg-raised p-1 text-sm text-paper shadow-2xl md:hidden"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left"
                  onClick={() => {
                    setMoreOpen(false);
                    setGroupInfoOpen(true);
                  }}
                >
                  <Info className="size-4 text-amber" aria-hidden />
                  群资料
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left"
                  onClick={() => {
                    setMoreOpen(false);
                    setSettingsTab("look");
                    setSettingsOpen(true);
                  }}
                >
                  <Settings className="size-4 text-amber" aria-hidden />
                  设置
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left"
                  onClick={() => {
                    setMoreOpen(false);
                    exportChat();
                  }}
                >
                  <Download className="size-4 text-amber" aria-hidden />
                  导出聊天记录
                </button>
              </div>
            </>
          )}
        </header>

        <UpdateBanner />

        {thread?.profile.notice ? (
          <button
            type="button"
            onClick={() => setGroupInfoOpen(true)}
            className="flex w-full items-start gap-2 border-b border-amber/40 bg-amber/8 px-4 py-2 text-left text-xs text-paper"
          >
            <span className="shrink-0 rounded-md bg-amber px-1.5 py-0.5 font-medium text-amber-ink">
              公告
            </span>
            <span className="min-w-0 flex-1 text-pretty text-muted">{thread.profile.notice}</span>
          </button>
        ) : null}

        <div className="scroller min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          <div
            className={
              talked
                ? "flex flex-col gap-4 px-4 py-4"
                : "flex min-h-full flex-col justify-center px-6 py-6"
            }
          >
            {messages.map((message) => {
              if (message.kind === "system") {
                return (
                  <p key={message.id} className="msg-in text-center text-xs text-pretty text-muted">
                    {message.text}
                  </p>
                );
              }
              if (message.kind === "user") {
                return (
                  <div key={message.id} className="msg-in ms-16 flex flex-col items-end gap-1">
                    <div className="bubble-me w-fit px-3.5 py-2.5 text-sm leading-normal break-words">
                      {message.text}
                    </div>
                    {ready && message.at > 0 && (
                      <time className="text-xs text-muted tabular-nums">{clock(message.at)}</time>
                    )}
                  </div>
                );
              }
              if (message.kind === "vision") {
                return (
                  <div key={message.id} className="msg-in ms-16 flex flex-col items-end gap-1">
                    <div className="vision-card w-fit max-w-[85%] overflow-hidden rounded-2xl border border-white/10 bg-white/6">
                      <img
                        src={message.image}
                        alt={message.caption}
                        className="max-h-64 w-full object-cover"
                        draggable={false}
                      />
                      <div className="space-y-1.5 px-3 py-2">
                        <p className="flex items-center gap-1.5 text-xs text-amber">
                          <ImagePlus className="size-3.5" aria-hidden />
                          识图
                          {message.vision ? "" : " · 本地"}
                        </p>
                        <p className="text-sm text-pretty text-paper">{message.caption}</p>
                        <p className="text-xs text-pretty text-muted">{message.comment}</p>
                        {message.sticker && (
                          <img
                            src={message.sticker}
                            alt="配的表情包"
                            className="sticker-img mt-1 h-20 w-20 object-contain"
                            loading="lazy"
                            draggable={false}
                          />
                        )}
                      </div>
                    </div>
                    {ready && message.at > 0 && (
                      <time className="text-xs text-muted tabular-nums">{clock(message.at)}</time>
                    )}
                  </div>
                );
              }
              const app = lookupApp(message.who, customApps);
              return (
                <div key={message.id} className="msg-in me-10 flex items-end gap-2">
                  <button
                    type="button"
                    className="app-icon grid h-11 w-11 shrink-0 place-items-center overflow-hidden font-display"
                    aria-label={`点名${app?.name ?? "App"}`}
                    onClick={() => {
                      if (!app) return;
                      setMentionOpen(true);
                      togglePick(app.id);
                    }}
                  >
                    {app?.avatar ? (
                      <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                    ) : (
                      (app?.mark ?? "?")
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className="mb-1 text-xs text-muted">{app?.name}</p>
                    {message.kind === "sticker" ? (
                      <div className="sticker-wrap">
                        <img
                          className="sticker-img"
                          src={message.image}
                          alt={message.alt || "表情包"}
                          loading="lazy"
                          draggable={false}
                          onError={(event) => {
                            const img = event.currentTarget;
                            if (img.dataset.fallback === "1") return;
                            img.dataset.fallback = "1";
                            img.src = `/api/sticker?e=${encodeURIComponent("✨")}&t=${encodeURIComponent(message.alt || "表情")}`;
                          }}
                        />
                        {message.caption ? (
                          <span className="sticker-caption">{message.caption}</span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="bubble-ai w-fit px-3.5 py-2.5 text-sm leading-normal break-words">
                        {message.text}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {!talked && (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="flex -space-x-2">
                  {members.map((app, index) => (
                    <span
                      key={app.id}
                      className="app-icon floaty grid h-14 w-14 place-items-center overflow-hidden border-2 border-white/15 font-display text-xl"
                      style={{ animationDelay: `${index * 0.4}s` }}
                    >
                      {app.avatar ? (
                        <img src={app.avatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        app.mark
                      )}
                    </span>
                  ))}
                </div>
                <h1 className="font-display text-2xl text-balance">
                  {members.length ? "这几个 App 已经在群里" : "群里还是空的"}
                </h1>
                <p className="max-w-xs text-sm text-pretty text-muted">
                  {members.length
                    ? "发一句，让手机里的 AI 一起回。想加别的，从侧边栏拉进来。"
                    : "打开侧边栏，把手机里装的 AI 拉进这个群。"}
                </p>
                {!members.length && (
                  <button
                    type="button"
                    className="btn-accent h-11 rounded-full px-4 text-sm md:hidden"
                    onClick={() => setMenuOpen(true)}
                  >
                    去拉 App
                  </button>
                )}
                <div className="flex max-w-sm flex-wrap justify-center gap-2">
                  {(quickPrompts.length ? quickPrompts : NO_PROMPTS).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="h-11 rounded-full border border-white/15 bg-white/5 px-3 text-sm text-paper backdrop-blur-sm"
                      onClick={() => {
                        setDraft(prompt);
                        fieldRef.current?.focus();
                      }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {typing && (
              <div className="msg-in flex items-center">
                <span className="typing-pill flex items-center gap-2">
                  <span className="dots" aria-hidden>
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="text-sm text-muted">{typing}</span>
                </span>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        <footer className="pad-safe border-t border-white/10 bg-ink/30 px-4 pt-3 backdrop-blur-xl">
          {blocked && (
            <p className="pb-2 text-center text-xs text-muted">今天的群聊额度用完了，明天再来。</p>
          )}
          {mentionOpen && members.length > 0 && (
            <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
              {members.map((app) => {
                const on = picked.includes(app.id);
                return (
                  <button
                    key={app.id}
                    type="button"
                    aria-pressed={on}
                    className={`h-10 shrink-0 rounded-full px-3 text-sm transition ${on ? "btn-accent" : "glass-soft text-paper"}`}
                    onClick={() => togglePick(app.id)}
                  >
                    @{app.name}
                  </button>
                );
              })}
            </div>
          )}
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <input
              ref={visionInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onPickImage(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              aria-label="识图发表情包"
              disabled={visionBusy || !members.length}
              onClick={() => visionInputRef.current?.click()}
              className="glass-soft grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/10 text-paper transition disabled:opacity-40"
            >
              <ImagePlus className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="点名某个 App"
              aria-pressed={mentionOpen}
              disabled={!members.length}
              onClick={() => {
                const next = !mentionOpen;
                setMentionOpen(next);
                if (!next) setPicked([]);
              }}
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${
                mentionOpen
                  ? "btn-accent"
                  : "glass-soft border border-white/10 text-paper"
              }`}
            >
              <AtSign className="size-4" aria-hidden />
            </button>
            <label className="min-w-0 flex-1">
              <span className="sr-only">消息</span>
              <textarea
                ref={fieldRef}
                rows={1}
                value={draft}
                maxLength={400}
                enterKeyHint="send"
                placeholder={members.length ? "跟群里说一句，@ 点名，或 /接口名 调接口" : "先从侧边栏把 App 拉进群"}
                className="max-h-32 min-h-11 w-full resize-none rounded-3xl border border-white/10 bg-white/6 px-4 py-3 text-base leading-normal text-paper outline-none backdrop-blur-md"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
            </label>
            <button
              type="submit"
              aria-label="发送"
              disabled={!draft.trim() || pending}
              className="btn-accent grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-40 disabled:shadow-none"
            >
              <Send className="size-5" aria-hidden />
            </button>
          </form>
        </footer>
      </main>

      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden" />
          <Dialog.Content className="drawer-panel glass-strong fixed inset-y-0 left-0 z-50 flex w-[88vw] max-w-xs flex-col border-r border-white/10 text-paper outline-none md:hidden">
            <Dialog.Title className="sr-only">侧边栏</Dialog.Title>
            <Dialog.Description className="sr-only">
              会话列表、手机里的 AI、最近话题和设置入口
            </Dialog.Description>
            <Sidebar
              onClose={() => setMenuOpen(false)}
              onOpenSettings={() => {
                setMenuOpen(false);
                setSettingsTab("look");
                setSettingsOpen(true);
              }}
              onOpenAccount={() => {
                setMenuOpen(false);
                setAccountOpen(true);
              }}
              onAddCustomApp={() => {
                setMenuOpen(false);
                setSettingsTab("persona");
                setSettingsOpen(true);
              }}
              onPickTopic={pickTopic}
              onThreadChange={resetTransient}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        initialTab={settingsTab}
        onOpenAnnouncement={() => {
          setSettingsOpen(false);
          setAnnouncementOpen(true);
        }}
      />
      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
      <GroupInfoDialog open={groupInfoOpen} onOpenChange={setGroupInfoOpen} />
      <AnnouncementDialog open={announcementOpen} onOpenChange={setAnnouncementOpen} />
    </div>
  );
}
