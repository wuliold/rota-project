/**
 * 发布信息：网页端代码、/api/version 接口、public/update.json、APK 版本号需要保持一致。
 * 每次发新版（无论是安装包还是网页内容更新）都改这里和 public/update.json。
 */
export const RELEASE = {
  versionCode: 10,
  versionName: "1.3.1",
  /** 网页内容版本：哪怕安装包没变，只要网页更新了就换这个值，客户端能提醒刷新 */
  webVersion: "2026.12.21.11",
  url: "/download/rota-1.3.1.apk",
  notes: "自由聊默认常开 · 安装包修正为最新线上地址 · 表情包二创梗图 · 话题可删除",
} as const;

export type ReleaseInfo = typeof RELEASE;
