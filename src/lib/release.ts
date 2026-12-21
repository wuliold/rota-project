/**
 * 发布信息：网页端代码、/api/version 接口、public/update.json、APK 版本号需要保持一致。
 * 每次发新版（无论是安装包还是网页内容更新）都改这里和 public/update.json。
 */
export const RELEASE = {
  versionCode: 10,
  versionName: "1.3.1",
  /** 网页内容版本：哪怕安装包没变，只要网页更新了就换这个值，客户端能提醒刷新 */
  webVersion: "2026.12.21.10",
  url: "/download/rota-1.3.1.apk",
  notes: "发版规则说明更新（手机端更新必升版本号） · 表情包换新图源 · 话题可删除 · 群聊内容隔离",
} as const;

export type ReleaseInfo = typeof RELEASE;
