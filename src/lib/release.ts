/**
 * 发布信息：网页端代码、/api/version 接口、public/update.json、APK 版本号需要保持一致。
 * 每次发新版（无论是安装包还是网页内容更新）都改这里和 public/update.json。
 */
export const RELEASE = {
  versionCode: 11,
  versionName: "1.3.2",
  /** 网页内容版本：哪怕安装包没变，只要网页更新了就换这个值，客户端能提醒刷新 */
  webVersion: "2026.12.21.13",
  url: "/download/rota-1.3.1.apk",
  notes: "v1.3.2 修复手机装不上：versionCode 升到 11 + 补齐 v2/v3 签名 · 自由聊默认常开 · 表情包二创梗图 · 话题可删除",
} as const;

export type ReleaseInfo = typeof RELEASE;
