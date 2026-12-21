/**
 * 发布信息：网页端代码、/api/version 接口、public/update.json、APK 版本号需要保持一致。
 * 每次发新版（无论是安装包还是网页内容更新）都改这里和 public/update.json。
 */
export const RELEASE = {
  versionCode: 11,
  versionName: "1.3.2",
  /** 网页内容版本：哪怕安装包没变，只要网页更新了就换这个值，客户端能提醒刷新 */
  webVersion: "2026.12.21.16",
  url: "/download/rota-1.3.2.apk",
  notes: "新增自定义群资料（头像/公告/群号/置顶/免打扰/群昵称）+ 识图发表情包：看图说话自动配梗图 · 修复安装包 dex 校验",
} as const;

export type ReleaseInfo = typeof RELEASE;
