/**
 * WorkBuddy 云服务客户端（手机号登录 + 用户信息/养成记忆云端保存）。
 * publicConfig 来自云服务开通结果，按平台约定随前端代码公开。
 */
import { createWorkBuddyCloud } from "@tencent-ai/workbuddy-cloud-sdk";

export const CLOUD_PUBLIC_CONFIG = {
  endpoint: "https://rota-group-chat.app.workbuddy.host",
  oauthRelayBaseUrl: "https://www.workbuddy.cn/v2/as/genie-baas/oauth",
  publishableKey: "wbpk_HKJngq1EJ8Pvkzt9QqwRac_9tybnebNwhvWnOWS48SVfmJAHUxTfFqI",
} as const;

export const PROFILE_TABLE = "rota_profiles";

export type RotaProfileRow = {
  id: number;
  owner_id: string;
  owner_name: string | null;
  nickname: string | null;
  call_name: string | null;
  bio: string | null;
  avatar: string | null;
  memories: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

type RotaProfileInsert = {
  id?: number;
  owner_id?: string;
  owner_name?: string | null;
  nickname?: string | null;
  call_name?: string | null;
  bio?: string | null;
  avatar?: string | null;
  memories?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
};

export type RotaDatabase = {
  public: {
    Tables: {
      rota_profiles: {
        Row: RotaProfileRow;
        Insert: RotaProfileInsert;
        Update: RotaProfileInsert;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

type CloudClient = ReturnType<typeof createWorkBuddyCloud<RotaDatabase>>;
let client: CloudClient | null = null;

/** 单例云客户端；只在浏览器端首次使用时创建（SSR 不触碰窗口对象）。 */
export function getCloud(): CloudClient {
  if (!client) {
    client = createWorkBuddyCloud<RotaDatabase>({
      endpoint: CLOUD_PUBLIC_CONFIG.endpoint,
      oauthRelayBaseUrl: CLOUD_PUBLIC_CONFIG.oauthRelayBaseUrl,
      publishableKey: CLOUD_PUBLIC_CONFIG.publishableKey,
    });
  }
  return client;
}

/** 138****5678 这种打码显示，页面不展示完整手机号或 token */
export function maskPhone(raw: string | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

export function isMainlandPhone(raw: string): boolean {
  return /^1\d{10}$/.test(raw.trim());
}
