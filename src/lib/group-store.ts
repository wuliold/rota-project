import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { type AppId, type CustomApp, isBuiltinAppId, lookupApp } from "@/data/apps";
import {
  type AiMemory,
  type MemoryKind,
  emptyMemory,
  extractMemories,
  mergeMemory,
  mergeMemoryText,
  sanitizeMemories,
} from "@/lib/memory";
import { cleanTopics, mergeTopics, topicsFromMessages, type TopicMemory } from "@/lib/topics";
import { cleanAppearance, DEFAULT_APPEARANCE, type Appearance } from "@/lib/theme";

export const DAILY_CAP = 24;
export const MAX_CUSTOM_APPS = 24;
export const MAX_PROMPTS = 8;
export const DEFAULT_PROMPTS = [
  "今晚吃什么，你们各说各的",
  "用一句话介绍你这个 App",
  "周末去不去爬山",
  "谁更适合写周报",
];

const DEFAULT_MEMBERS: AppId[] = ["deepseek", "kimi", "claude"];

export type ChatMessage =
  | { id: string; kind: "user"; text: string; at: number }
  | { id: string; kind: "ai"; who: AppId; text: string; at: number }
  | {
      id: string;
      kind: "sticker";
      who: AppId;
      image: string;
      alt: string;
      caption: string;
      at: number;
    }
  | {
      id: string;
      kind: "vision";
      /** 用户上传的图片（压缩后的 data URL） */
      image: string;
      /** 识别到的画面描述 */
      caption: string;
      /** 看图评论 */
      comment: string;
      /** 配的表情包地址（可能为空） */
      sticker: string;
      /** 是否真视觉模型识别 */
      vision: boolean;
      at: number;
    }
  | { id: string; kind: "system"; text: string; at: number };

type NewMessage =
  | { kind: "user"; text: string }
  | { kind: "ai"; who: AppId; text: string }
  | { kind: "sticker"; who: AppId; image: string; alt: string; caption: string }
  | { kind: "vision"; image: string; caption: string; comment: string; sticker: string; vision: boolean }
  | { kind: "system"; text: string };

/** QQ 式群资料：头像、公告、群号、置顶、免打扰、我的群昵称 */
export type ThreadProfile = {
  /** 群头像：emoji 或空（空则用默认头像） */
  avatar: string;
  /** 群公告 */
  notice: string;
  /** 群号（展示用，创建时生成） */
  number: string;
  /** 我在本群的昵称 */
  myNickname: string;
  /** 置顶 */
  pinned: boolean;
  /** 消息免打扰 */
  muted: boolean;
};

export const DEFAULT_THREAD_PROFILE: ThreadProfile = {
  avatar: "",
  notice: "",
  number: "",
  myNickname: "",
  pinned: false,
  muted: false,
};

const AVATAR_EMOJIS = ["🤖", "🐳", "🐉", "🎭", "👾", "🦊", "🐱", "🌙", "⚡", "🍀", "🔥", "🧠"];

export function groupAvatarChoices(): string[] {
  return [...AVATAR_EMOJIS];
}

export type Thread = {
  id: string;
  name: string;
  memberIds: AppId[];
  messages: ChatMessage[];
  roundsDate: string;
  rounds: number;
  topics: TopicMemory[];
  createdAt: number;
  updatedAt: number;
  profile: ThreadProfile;
};

type Persisted = {
  threads: Thread[];
  activeId: string;
  autoReply: boolean;
  appearance: Appearance;
  customApps: CustomApp[];
  quickPrompts: string[];
  backgroundImage: string;
  /** 每个 AI 的养成记忆，跨群共享 */
  memories: Record<string, AiMemory>;
};

type GroupState = Persisted & {
  pull: (id: AppId) => void;
  kick: (id: AppId) => void;
  push: (message: NewMessage) => void;
  markRound: (day: string) => void;
  rename: (name: string) => void;
  /** 更新当前群的资料（头像/公告/群昵称/置顶/免打扰） */
  updateProfile: (patch: Partial<ThreadProfile>) => void;
  /** 对指定群切换置顶 */
  togglePin: (id: string) => void;
  toggleMute: (id: string) => void;
  clearChat: () => void;
  rememberTopics: (words: string[]) => void;
  forgetTopic: (word: string) => void;
  setAutoReply: (on: boolean) => void;
  setAppearance: (patch: Partial<Appearance>) => void;
  addCustomApp: (input: {
    name: string;
    mark?: string;
    persona?: string;
    voice?: string;
    avatar?: string;
  }) => void;
  updateCustomApp: (
    id: string,
    input: { name?: string; mark?: string; persona?: string; voice?: string; avatar?: string },
  ) => void;
  removeCustomApp: (id: string) => void;
  setQuickPrompts: (prompts: string[]) => void;
  setBackgroundImage: (dataUrl: string) => void;
  newThread: () => void;
  switchThread: (id: string) => void;
  deleteThread: (id: string) => void;
  /** 一轮对话结束后给群成员涨亲密度，并从用户消息里提取可长期记住的事 */
  recordChat: (input: {
    memberIds: string[];
    responderIds: string[];
    mentionIds: string[];
    text: string;
    threadId: string;
    threadName: string;
  }) => void;
  removeMemory: (appId: string, memoryId: string) => void;
  clearMemories: (appId: string) => void;
  /** 登录后把云端记忆库合并进本地（取等级高的一份 + 合并条目） */
  mergeCloudMemories: (raw: unknown) => void;
  /** 手动给某个 AI 加一条记忆 */
  addMemory: (appId: string, text: string, kind: MemoryKind) => void;
};

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = `${now.getMonth() + 1}`.padStart(2, "0");
  const d = `${now.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function uid(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 10);
}

function stamp(partial: NewMessage): ChatMessage {
  const base = { id: crypto.randomUUID(), at: Date.now() };
  if (partial.kind === "ai") return { ...base, kind: "ai", who: partial.who, text: partial.text };
  if (partial.kind === "user") return { ...base, kind: "user", text: partial.text };
  if (partial.kind === "sticker") {
    return {
      ...base,
      kind: "sticker",
      who: partial.who,
      image: partial.image,
      alt: partial.alt,
      caption: partial.caption,
    };
  }
  if (partial.kind === "vision") {
    return {
      ...base,
      kind: "vision",
      image: partial.image,
      caption: partial.caption,
      comment: partial.comment,
      sticker: partial.sticker,
      vision: partial.vision,
    };
  }
  return { ...base, kind: "system", text: partial.text };
}

function cleanCustomApps(raw: unknown): CustomApp[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomApp[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as {
      id?: unknown;
      name?: unknown;
      mark?: unknown;
      persona?: unknown;
      voice?: unknown;
      avatar?: unknown;
    };
    const id = typeof row.id === "string" && /^custom-[a-z0-9]{4,20}$/.test(row.id) ? row.id : "";
    const name = typeof row.name === "string" ? row.name.trim().slice(0, 12) : "";
    if (!id || !name || out.some((app) => app.id === id || app.name === name)) continue;
    const mark = (typeof row.mark === "string" && row.mark.trim() ? row.mark.trim() : name).slice(0, 2);
    const persona = typeof row.persona === "string" ? row.persona.trim().slice(0, 80) : "";
    const voice = typeof row.voice === "string" ? row.voice.trim().slice(0, 120) : "";
    const avatar = cleanAvatar(row.avatar);
    out.push({ id, name, mark, persona, voice, avatar });
    if (out.length >= MAX_CUSTOM_APPS) break;
  }
  return out;
}

function cleanAvatar(raw: unknown): string {
  if (typeof raw !== "string") return "";
  if (!raw.startsWith("data:image/")) return "";
  if (raw.length > 600_000) return "";
  return raw;
}

function cleanPrompts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_PROMPTS;
  const list = raw
    .map((value) => (typeof value === "string" ? value.trim().slice(0, 24) : ""))
    .filter(Boolean)
    .slice(0, MAX_PROMPTS);
  return list.length ? list : DEFAULT_PROMPTS;
}

function cleanBackgroundImage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  if (!raw.startsWith("data:image/")) return "";
  if (raw.length > 3_800_000) return "";
  return raw;
}

function isMessage(value: unknown, allowed: (id: string) => boolean): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string") return false;
  const kind = item.kind;
  if (kind === "user" || kind === "system") {
    return typeof item.text === "string" && item.text.length <= 2000;
  }
  if (kind === "ai") {
    return (
      typeof item.who === "string" &&
      allowed(item.who) &&
      typeof item.text === "string" &&
      item.text.length <= 2000
    );
  }
  if (kind === "sticker") {
    return (
      typeof item.who === "string" &&
      allowed(item.who) &&
      typeof item.image === "string" &&
      (item.image.startsWith("/api/sticker") || item.image.startsWith("/stickers/")) &&
      item.image.length <= 2000 &&
      typeof item.alt === "string" &&
      item.alt.length <= 40 &&
      typeof item.caption === "string" &&
      item.caption.length <= 40
    );
  }
  if (kind === "vision") {
    return (
      typeof item.image === "string" &&
      item.image.startsWith("data:image/") &&
      item.image.length <= 2_000_000 &&
      typeof item.caption === "string" &&
      typeof item.comment === "string"
    );
  }
  return false;
}

function cleanGroupAvatar(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // 自定义图片头像（压缩后的小图）
  if (raw.startsWith("data:image/")) return raw.length > 320_000 ? "" : raw;
  // emoji 头像
  return raw.trim().slice(0, 4);
}

function cleanProfile(raw: unknown): ThreadProfile {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_THREAD_PROFILE };
  const data = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  return {
    avatar: cleanGroupAvatar(data.avatar),
    notice: typeof data.notice === "string" ? data.notice.trim().slice(0, 200) : "",
    number: /^\d{6,12}$/.test(String(data.number ?? "")) ? String(data.number) : makeGroupNumber(),
    myNickname: str(data.myNickname, 12),
    pinned: data.pinned === true,
    muted: data.muted === true,
  };
}

function makeGroupNumber(): string {
  // 群号：6~9 位纯数字，读起来像 QQ 群号
  return String(Math.floor(100000 + Math.random() * 899999));
}

function createThread(partial: Partial<Thread> = {}): Thread {
  const now = Date.now();
  return {
    id: partial.id ?? `t-${uid()}`,
    name: partial.name?.trim().slice(0, 16) || "AI 小群",
    memberIds: partial.memberIds ? [...partial.memberIds] : [...DEFAULT_MEMBERS],
    messages: partial.messages ? [...partial.messages] : [],
    roundsDate: partial.roundsDate ?? "",
    rounds: partial.rounds ?? 0,
    topics: partial.topics ? [...partial.topics] : [],
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
    profile: partial.profile ? cleanProfile(partial.profile) : { ...DEFAULT_THREAD_PROFILE, number: makeGroupNumber() },
  };
}

function cleanThread(raw: unknown, allowed: (id: string) => boolean): Thread | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const id =
    typeof data.id === "string" && /^[a-z0-9-]{2,40}$/i.test(data.id) ? data.id : `t-${uid()}`;
  const name =
    typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 16) : "AI 小群";
  const memberIds = Array.isArray(data.memberIds)
    ? [...new Set(data.memberIds.filter((item): item is AppId => typeof item === "string" && allowed(item)))]
    : [...DEFAULT_MEMBERS];
  const messages = Array.isArray(data.messages)
    ? data.messages.filter((item) => isMessage(item, allowed)).slice(-100)
    : [];
  const roundsDate = typeof data.roundsDate === "string" ? data.roundsDate : "";
  const rounds =
    typeof data.rounds === "number" && Number.isFinite(data.rounds)
      ? Math.max(0, Math.floor(data.rounds))
      : 0;
  const storedTopics = cleanTopics(data.topics);
  const topics = storedTopics.length ? storedTopics : topicsFromMessages(messages);
  const now = Date.now();
  const createdAt = typeof data.createdAt === "number" && Number.isFinite(data.createdAt) ? data.createdAt : now;
  const updatedAt = typeof data.updatedAt === "number" && Number.isFinite(data.updatedAt) ? data.updatedAt : createdAt;
  const profile = cleanProfile(data.profile);
  return { id, name, memberIds, messages, roundsDate, rounds, topics, createdAt, updatedAt, profile };
}

function initialPersisted(): Persisted {
  const first = createThread();
  return {
    threads: [first],
    activeId: first.id,
    autoReply: true,
    appearance: DEFAULT_APPEARANCE,
    customApps: [],
    quickPrompts: DEFAULT_PROMPTS,
    backgroundImage: "",
    memories: {},
  };
}

function pickPersisted(raw: unknown): Persisted {
  if (!raw || typeof raw !== "object") return initialPersisted();
  const data = raw as Partial<Persisted> & Record<string, unknown>;
  const customApps = cleanCustomApps(data.customApps);
  const allowed = (id: string) => isBuiltinAppId(id) || customApps.some((app) => app.id === id);

  let threads: Thread[] = [];
  if (Array.isArray(data.threads)) {
    threads = data.threads
      .map((item) => cleanThread(item, allowed))
      .filter((thread): thread is Thread => thread !== null);
    const seen = new Set<string>();
    threads = threads.filter((thread) => {
      if (seen.has(thread.id)) return false;
      seen.add(thread.id);
      return true;
    });
  }

  if (!threads.length) {
    // 兼容旧版本的单会话数据（memberIds / messages / groupName 直接挂在顶层）
    const legacyMembers = Array.isArray(data.memberIds)
      ? data.memberIds.filter((id): id is AppId => typeof id === "string" && allowed(id))
      : [];
    const legacyMessages = Array.isArray(data.messages)
      ? data.messages.filter((item) => isMessage(item, allowed)).slice(-100)
      : [];
    const legacyTopics = cleanTopics(data.topics);
    const legacyName =
      typeof data.groupName === "string" && data.groupName.trim()
        ? data.groupName.trim().slice(0, 16)
        : "AI 小群";
    const legacyRounds =
      typeof data.rounds === "number" && Number.isFinite(data.rounds)
        ? Math.max(0, Math.floor(data.rounds))
        : 0;
    threads = [
      createThread({
        id: "t-main",
        name: legacyName,
        memberIds: legacyMembers.length ? legacyMembers : [...DEFAULT_MEMBERS],
        messages: legacyMessages,
        topics: legacyTopics.length ? legacyTopics : topicsFromMessages(legacyMessages),
        rounds: legacyRounds,
        roundsDate: typeof data.roundsDate === "string" ? data.roundsDate : "",
      }),
    ];
  }

  const activeId =
    typeof data.activeId === "string" && threads.some((thread) => thread.id === data.activeId)
      ? data.activeId
      : threads[0]!.id;
  const autoReply = typeof data.autoReply === "boolean" ? data.autoReply : true;
  const appearance = cleanAppearance(data.appearance);
  const quickPrompts = cleanPrompts(data.quickPrompts);
  const backgroundImage = cleanBackgroundImage(data.backgroundImage);
  const rawMemories = sanitizeMemories(data.memories);
  const memories: Record<string, AiMemory> = {};
  for (const [id, value] of Object.entries(rawMemories)) {
    if (allowed(id)) memories[id] = value;
  }
  return { threads, activeId, autoReply, appearance, customApps, quickPrompts, backgroundImage, memories };
}

function updateActive(state: Persisted, updater: (thread: Thread) => Thread): Partial<Persisted> {
  return {
    threads: state.threads.map((thread) =>
      thread.id === state.activeId ? updater(thread) : thread,
    ),
  };
}

const INITIAL = initialPersisted();

export const useGroup = create<GroupState>()(
  persist(
    (set) => ({
      ...INITIAL,
      pull: (id) =>
        set((state) =>
          updateActive(state, (thread) => {
            if (thread.memberIds.includes(id)) return thread;
            const app = lookupApp(id, state.customApps);
            if (!app) return thread;
            return {
              ...thread,
              memberIds: [...thread.memberIds, id],
              messages: [
                ...thread.messages,
                stamp({ kind: "system", text: `你把${app.name}拉进了群` }),
              ].slice(-100),
              updatedAt: Date.now(),
            };
          }),
        ),
      kick: (id) =>
        set((state) =>
          updateActive(state, (thread) => {
            if (!thread.memberIds.includes(id)) return thread;
            const app = lookupApp(id, state.customApps);
            return {
              ...thread,
              memberIds: thread.memberIds.filter((memberId) => memberId !== id),
              messages: [
                ...thread.messages,
                stamp({
                  kind: "system",
                  text: app ? `${app.name}被移出了群` : "有个 App 被移出了群",
                }),
              ].slice(-100),
              updatedAt: Date.now(),
            };
          }),
        ),
      push: (partial) =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            messages: [...thread.messages, stamp(partial)].slice(-100),
            updatedAt: Date.now(),
          })),
        ),
      markRound: (day) =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            roundsDate: day,
            rounds: thread.roundsDate === day ? thread.rounds + 1 : 1,
          })),
        ),
      rename: (name) =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            name: name.trim().slice(0, 16) || "AI 小群",
            updatedAt: Date.now(),
          })),
        ),
      updateProfile: (patch) =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            profile: cleanProfile({ ...thread.profile, ...patch }),
            updatedAt: Date.now(),
          })),
        ),
      togglePin: (id) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === id
              ? { ...thread, profile: { ...thread.profile, pinned: !thread.profile.pinned } }
              : thread,
          ),
        })),
      toggleMute: (id) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === id
              ? { ...thread, profile: { ...thread.profile, muted: !thread.profile.muted } }
              : thread,
          ),
        })),
      clearChat: () =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            messages: [stamp({ kind: "system", text: "聊天记录和话题记忆都清掉了。群里的 App 还在。" })],
            topics: [],
            updatedAt: Date.now(),
          })),
        ),
      rememberTopics: (words) =>
        set((state) => {
          if (!words.length) return state;
          return updateActive(state, (thread) => ({
            ...thread,
            topics: mergeTopics(thread.topics, words),
          }));
        }),
      forgetTopic: (word) =>
        set((state) =>
          updateActive(state, (thread) => ({
            ...thread,
            topics: thread.topics.filter((topic) => topic.word !== word),
            updatedAt: Date.now(),
          })),
        ),
      setAutoReply: (on) => set(() => ({ autoReply: on })),
      setAppearance: (patch) =>
        set((state) => ({ appearance: cleanAppearance({ ...state.appearance, ...patch }) })),
      addCustomApp: ({ name, mark, persona, voice, avatar }) =>
        set((state) => {
          const cleanName = name.trim().slice(0, 12);
          if (!cleanName || state.customApps.length >= MAX_CUSTOM_APPS) return state;
          if (state.customApps.some((app) => app.name === cleanName)) return state;
          let id = `custom-${uid()}`;
          while (state.customApps.some((app) => app.id === id)) id = `custom-${uid()}`;
          const app: CustomApp = {
            id,
            name: cleanName,
            mark: (mark?.trim() || cleanName).slice(0, 2),
            persona: (persona ?? "").trim().slice(0, 80),
            voice: (voice ?? "").trim().slice(0, 120),
            avatar: cleanAvatar(avatar),
          };
          return { customApps: [...state.customApps, app] };
        }),
      updateCustomApp: (id, input) =>
        set((state) => {
          const target = state.customApps.find((app) => app.id === id);
          if (!target) return state;
          const nextName = input.name !== undefined ? input.name.trim().slice(0, 12) : target.name;
          if (!nextName) return state;
          if (nextName !== target.name && state.customApps.some((app) => app.name === nextName)) {
            return state;
          }
          return {
            customApps: state.customApps.map((app) =>
              app.id !== id
                ? app
                : {
                    ...app,
                    name: nextName,
                    mark:
                      input.mark !== undefined
                        ? (input.mark.trim() || nextName).slice(0, 2)
                        : app.mark,
                    persona:
                      input.persona !== undefined
                        ? input.persona.trim().slice(0, 80)
                        : app.persona,
                    voice:
                      input.voice !== undefined ? input.voice.trim().slice(0, 120) : app.voice,
                    avatar: input.avatar !== undefined ? cleanAvatar(input.avatar) : app.avatar,
                  },
            ),
          };
        }),
      removeCustomApp: (id) =>
        set((state) => {
          const app = state.customApps.find((item) => item.id === id);
          if (!app) return state;
          return {
            customApps: state.customApps.filter((item) => item.id !== id),
            threads: state.threads.map((thread) => {
              if (!thread.memberIds.includes(id)) return thread;
              return {
                ...thread,
                memberIds: thread.memberIds.filter((memberId) => memberId !== id),
                messages: [
                  ...thread.messages,
                  stamp({ kind: "system", text: `${app.name}被删除了` }),
                ].slice(-100),
                updatedAt: Date.now(),
              };
            }),
          };
        }),
      setQuickPrompts: (prompts) => set(() => ({ quickPrompts: cleanPrompts(prompts) })),
      setBackgroundImage: (dataUrl) =>
        set(() => ({ backgroundImage: cleanBackgroundImage(dataUrl) })),
      newThread: () =>
        set((state) => {
          const active = state.threads.find((thread) => thread.id === state.activeId);
          const members = active?.memberIds.length ? [...active.memberIds] : [...DEFAULT_MEMBERS];
          const usedNames = new Set(state.threads.map((thread) => thread.name));
          let n = state.threads.length + 1;
          let name = `AI 小群 ${n}`;
          while (usedNames.has(name)) {
            n += 1;
            name = `AI 小群 ${n}`;
          }
          const thread = createThread({ name, memberIds: members });
          return { threads: [...state.threads, thread], activeId: thread.id };
        }),
      switchThread: (id) =>
        set((state) =>
          id !== state.activeId && state.threads.some((thread) => thread.id === id)
            ? { activeId: id }
            : state,
        ),
      deleteThread: (id) =>
        set((state) => {
          const remaining = state.threads.filter((thread) => thread.id !== id);
          if (!remaining.length || remaining.length === state.threads.length) {
            if (remaining.length === state.threads.length) return state;
            const fresh = createThread({ name: "AI 小群" });
            return { threads: [fresh], activeId: fresh.id };
          }
          const activeId = remaining.some((thread) => thread.id === state.activeId)
            ? state.activeId
            : remaining[0]!.id;
          return { threads: remaining, activeId };
        }),
      recordChat: ({ memberIds, responderIds, mentionIds, text, threadName }) =>
        set((state) => {
          const now = Date.now();
          const drafts = text ? extractMemories(text) : [];
          const ids = [...new Set(memberIds)];
          if (!ids.length) return state;
          const memories = { ...state.memories };
          for (const id of ids) {
            const prev = memories[id] ?? emptyMemory();
            const isResponder = responderIds.includes(id);
            const isMentioned = mentionIds.includes(id);
            // 开口说话涨得多，被点名再多涨一点；旁听的也能混个脸熟
            const gain = (isResponder ? 3 : 1) + (isMentioned ? 2 : 0);
            let items = prev.memories;
            if (drafts.length) {
              const chance = isMentioned ? 0.9 : isResponder ? 0.75 : 0.45;
              for (const draft of drafts) {
                if (Math.random() <= chance) {
                  items = mergeMemory(items, draft, { from: threadName, at: now });
                }
              }
            }
            memories[id] = {
              exp: Math.min(99999, prev.exp + gain),
              rounds: prev.rounds + 1,
              lastChatAt: now,
              memories: items,
            };
          }
          return { memories };
        }),
      removeMemory: (appId, memoryId) =>
        set((state) => {
          const target = state.memories[appId];
          if (!target) return state;
          return {
            memories: {
              ...state.memories,
              [appId]: {
                ...target,
                memories: target.memories.filter((item) => item.id !== memoryId),
              },
            },
          };
        }),
      clearMemories: (appId) =>
        set((state) => {
          const target = state.memories[appId];
          if (!target) return state;
          return {
            memories: { ...state.memories, [appId]: { ...target, memories: [] } },
          };
        }),
      mergeCloudMemories: (raw) =>
        set((state) => {
          const remote = sanitizeMemories(raw);
          const merged: Record<string, AiMemory> = { ...state.memories };
          for (const [id, remoteMem] of Object.entries(remote)) {
            const local = merged[id];
            if (!local) {
              merged[id] = remoteMem;
              continue;
            }
            let items = [...local.memories];
            for (const item of remoteMem.memories) {
              items = mergeMemory(items, { text: item.text, kind: item.kind }, { from: item.from, at: item.at });
            }
            merged[id] = {
              exp: Math.max(local.exp, remoteMem.exp),
              rounds: Math.max(local.rounds, remoteMem.rounds),
              lastChatAt: Math.max(local.lastChatAt, remoteMem.lastChatAt),
              memories: items,
            };
          }
          return { memories: merged };
        }),
      addMemory: (appId, text, kind) =>
        set((state) => {
          const prev = state.memories[appId] ?? emptyMemory();
          return {
            memories: {
              ...state.memories,
              [appId]: {
                ...prev,
                memories: mergeMemoryText(prev.memories, text, kind, {}),
              },
            },
          };
        }),
    }),
    {
      name: "jiqun-2",
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window === "undefined"
          ? { getItem: () => null, setItem: () => {}, removeItem: () => {} }
          : localStorage,
      ),
      partialize: (state) => ({
        threads: state.threads,
        activeId: state.activeId,
        autoReply: state.autoReply,
        appearance: state.appearance,
        customApps: state.customApps,
        quickPrompts: state.quickPrompts,
        backgroundImage: state.backgroundImage,
        memories: state.memories,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...pickPersisted(persisted),
      }),
    },
  ),
);

export function useActiveThread(): Thread | undefined {
  return useGroup((state) => state.threads.find((thread) => thread.id === state.activeId));
}
