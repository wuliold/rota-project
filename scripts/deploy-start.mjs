#!/usr/bin/env node
/**
 * 发布环境统一启动脚本：先构建，再在 PORT（默认 3000）上启动 0.0.0.0 预览服务。
 * 使用 node 直接调用 vite 入口，不依赖 shell 展开环境变量或 PATH。
 */
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "3000";
const wrapper = join(root, "scripts", "with-app-env.mjs");

const build = spawnSync(process.execPath, [wrapper, "vite", "build"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});
if (build.status !== 0) process.exit(build.status ?? 1);

const child = spawn(
  process.execPath,
  [wrapper, "vite", "preview", "--host", "0.0.0.0", "--port", String(port), "--strictPort"],
  { cwd: root, stdio: "inherit", env: process.env },
);
child.on("exit", (code) => process.exit(code ?? 0));
