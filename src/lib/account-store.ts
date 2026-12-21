/**
 * 账号状态：手机号验证码登录、用户资料（昵称/称呼/签名/头像字）与养成记忆的云端同步。
 * 未登录时应用照常本地可用；登录后资料与记忆库存到云端，换设备登录即可恢复。
 */
import { create } from "zustand";
import { PROFILE_TABLE, getCloud, isMainlandPhone } from "@/lib/cloud";
import { useGroup } from "@/lib/group-store";

export type UserProfile = {
  nickname: string;
  callName: string;
  bio: string;
  avatar: string;
};

export const EMPTY_PROFILE: UserProfile = { nickname: "", callName: "", bio: "", avatar: "" };

type AccountState = {
  booted: boolean;
  status: "loading" | "signed_out" | "signed_in";
  userId: string;
  phone: string;
  profile: UserProfile;
  syncing: boolean;
  lastSyncAt: number;
  initialized: boolean;
  pendingOtp: { phone: string; verificationId: string; isExistingUser: boolean } | null;
};

type AccountActions = {
  init: () => Promise<void>;
  sendCode: (phone: string) => Promise<{ ok: boolean; error?: string }>;
  verifyCode: (phone: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  saveProfile: (patch: Partial<UserProfile>) => Promise<{ ok: boolean; error?: string }>;
  syncMemoriesNow: () => Promise<{ ok: boolean; error?: string }>;
  scheduleMemorySync: () => void;
  signOut: () => Promise<void>;
};

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let rowExists = false;
let authUnsub: (() => void) | null = null;

type ProfileRow = {
  owner_id?: string | null;
  owner_name?: string | null;
  nickname?: string | null;
  call_name?: string | null;
  bio?: string | null;
  avatar?: string | null;
  memories?: unknown;
};

function toProfile(row: ProfileRow): UserProfile {
  return {
    nickname: String(row.nickname ?? "").slice(0, 16),
    callName: String(row.call_name ?? "").slice(0, 8),
    bio: String(row.bio ?? "").slice(0, 60),
    avatar: String(row.avatar ?? "").slice(0, 2),
  };
}

function cleanProfilePatch(patch: Partial<UserProfile>): Partial<UserProfile> {
  const out: Partial<UserProfile> = {};
  if (patch.nickname !== undefined) out.nickname = patch.nickname.trim().slice(0, 16);
  if (patch.callName !== undefined) out.callName = patch.callName.trim().slice(0, 8);
  if (patch.bio !== undefined) out.bio = patch.bio.trim().slice(0, 60);
  if (patch.avatar !== undefined) out.avatar = patch.avatar.trim().slice(0, 2);
  return out;
}

export const useAccount = create<AccountState & AccountActions>()((set, get) => ({
  booted: false,
  status: "loading",
  userId: "",
  phone: "",
  profile: EMPTY_PROFILE,
  syncing: false,
  lastSyncAt: 0,
  initialized: false,
  pendingOtp: null,

  init: async () => {
    if (get().initialized) return;
    set({ initialized: true });
    if (typeof window === "undefined") return;
    try {
      const cloud = getCloud();
      const { data: session } = await cloud.auth.getSession();
      if (session?.user) {
        await adoptSession(session.user.id, session.user.phone ?? "", set, get);
      } else {
        set({ status: "signed_out", booted: true });
      }
      if (!authUnsub) {
        authUnsub = cloud.auth.onAuthStateChange((event, nextSession) => {
          if (event === "SIGNED_OUT" || !nextSession?.user) {
            set({ status: "signed_out", userId: "", phone: "", profile: EMPTY_PROFILE, booted: true });
          }
        });
      }
    } catch (error) {
      console.error("[account] init failed", error instanceof Error ? error.message : "error");
      set({ status: "signed_out", booted: true });
    }
  },

  sendCode: async (phone) => {
    const value = phone.trim();
    if (!isMainlandPhone(value)) return { ok: false, error: "请输入正确的 11 位手机号" };
    try {
      const sent = await getCloud().auth.sendOtp({ phone: value });
      if (sent.error) return { ok: false, error: sent.error.message || "验证码发送失败，请稍后再试" };
      const data = sent.data as { verificationId?: string; isExistingUser?: boolean } | undefined;
      if (!data?.verificationId) return { ok: false, error: "验证码发送失败，请稍后再试" };
      set({
        pendingOtp: {
          phone: value,
          verificationId: data.verificationId,
          isExistingUser: Boolean(data.isExistingUser),
        },
      });
      return { ok: true };
    } catch (error) {
      console.error("[account] sendCode failed", error instanceof Error ? error.message : "error");
      return { ok: false, error: "网络开小差了，稍后再试" };
    }
  },

  verifyCode: async (phone, code) => {
    const value = phone.trim();
    const token = code.trim();
    if (!pendingOtpReady(value, get().pendingOtp)) {
      return { ok: false, error: "请先获取验证码" };
    }
    const pending = get().pendingOtp!;
    if (!/^\d{4,8}$/.test(token)) return { ok: false, error: "请输入收到的验证码" };
    try {
      const cloud = getCloud();
      const done = await cloud.auth.verifyOtp({
        phone: value,
        verificationId: pending.verificationId,
        isExistingUser: pending.isExistingUser,
        token,
      });
      if (done.error) return { ok: false, error: done.error.message || "验证码不对，再检查一下" };
      const session = done.data as { user?: { id?: string; phone?: string } } | null;
      if (!session?.user?.id) return { ok: false, error: "登录没有完成，请再试一次" };
      set({ pendingOtp: null });
      await adoptSession(session.user.id, session.user.phone ?? value, set, get);
      return { ok: true };
    } catch (error) {
      console.error("[account] verifyCode failed", error instanceof Error ? error.message : "error");
      return { ok: false, error: "网络开小差了，稍后再试" };
    }
  },

  saveProfile: async (patch) => {
    const clean = cleanProfilePatch(patch);
    const profile = { ...get().profile, ...clean };
    set({ profile });
    if (get().status !== "signed_in") return { ok: true };
    return writeProfile(set, get, profile, false);
  },

  syncMemoriesNow: async () => {
    if (get().status !== "signed_in") return { ok: false, error: "未登录" };
    return writeProfile(set, get, get().profile, true);
  },

  scheduleMemorySync: () => {
    if (get().status !== "signed_in") return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      void get().syncMemoriesNow();
    }, 1800);
  },

  signOut: async () => {
    try {
      await getCloud().auth.signOut();
    } catch {
      // 断网也能登出：清本地状态
    }
    rowExists = false;
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    set({ status: "signed_out", userId: "", phone: "", profile: EMPTY_PROFILE, pendingOtp: null });
  },
}));

function pendingOtpReady(
  phone: string,
  pending: { phone: string; verificationId: string; isExistingUser: boolean } | null,
): boolean {
  return Boolean(pending && pending.phone === phone && pending.verificationId);
}

type SetFn = (partial: Partial<AccountState>) => void;
type GetFn = () => AccountState & AccountActions;

/** 登录成功后：读取云端资料与记忆库，合并本地养成进度 */
async function adoptSession(userId: string, phone: string, set: SetFn, get: GetFn) {
  set({ status: "signed_in", userId, phone, booted: true });
  try {
    const cloud = getCloud();
    const { data, error } = await cloud.database
      .from(PROFILE_TABLE)
      .select("owner_id, owner_name, nickname, call_name, bio, avatar, memories")
      .maybeSingle();
    if (error) throw error;
    const row = (data ?? null) as ProfileRow | null;
    if (row) {
      rowExists = true;
      const profile = toProfile(row);
      set({ profile, lastSyncAt: Date.now() });
      if (row.memories && typeof row.memories === "object") {
        // 云端记忆合并进本地（取等级高的一份 + 合并条目）
        useGroup.getState().mergeCloudMemories(row.memories);
      }
      await writeProfile(set, get, profile, true);
    } else {
      rowExists = false;
      // 新账号：把本机现有的养成记忆先备份上去
      await writeProfile(set, get, get().profile, true);
    }
  } catch (error) {
    console.error("[account] load profile failed", error instanceof Error ? error.message : "error");
  }
}

/** 把资料 + 当前记忆库写到云端（行不存在则创建） */
async function writeProfile(
  set: SetFn,
  get: GetFn,
  profile: UserProfile,
  includeMemories: boolean,
): Promise<{ ok: boolean; error?: string }> {
  if (get().status !== "signed_in") return { ok: true };
  set({ syncing: true });
  try {
    const cloud = getCloud();
    const payload: {
      nickname?: string | null;
      call_name?: string | null;
      bio?: string | null;
      avatar?: string | null;
      updated_at?: string;
      memories?: Record<string, unknown>;
    } = {
      nickname: profile.nickname || null,
      call_name: profile.callName || null,
      bio: profile.bio || null,
      avatar: profile.avatar || null,
      updated_at: new Date().toISOString(),
    };
    if (includeMemories) payload.memories = useGroup.getState().memories as unknown as Record<string, unknown>;

    if (rowExists) {
      const { data, error } = await cloud.database
        .from(PROFILE_TABLE)
        .update(payload)
        .eq("owner_id", get().userId)
        .select("id");
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        // 没更新到（行可能被删了）：改走插入
        rowExists = false;
        return writeProfile(set, get, profile, includeMemories);
      }
    } else {
      const insertPayload = { ...payload, owner_name: profile.nickname || null };
      const { error } = await cloud.database.from(PROFILE_TABLE).insert(insertPayload).select("id");
      if (error) {
        if (error.code === "23505") {
          rowExists = true;
          return writeProfile(set, get, profile, includeMemories);
        }
        throw error;
      }
      rowExists = true;
    }
    set({ syncing: false, lastSyncAt: Date.now() });
    return { ok: true };
  } catch (error) {
    console.error("[account] save profile failed", error instanceof Error ? error.message : "error");
    set({ syncing: false });
    return { ok: false, error: "云端保存失败，稍后会自动重试" };
  }
}
