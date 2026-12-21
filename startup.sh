#!/bin/sh
set -eu
cd /workspace
node scripts/preview.mjs stop || true
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/; then
  exit 0
fi
if [ -d /workspace/.vercel/output ]; then
  npm run preview -- --host 0.0.0.0 --port 8080 >>/tmp/app-startup.log 2>&1 &
else
  npm run dev >>/tmp/app-startup.log 2>&1 &
fi
