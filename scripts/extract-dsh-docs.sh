#!/usr/bin/env bash
# Extract DSH package docs (README/package.json) from app.asar into docs/dsh/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/docs/dsh"
NODE="${DSH_NODE_EXECUTABLE:-/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness}"
INSTALL="${DSH_INSTALL_DIR:-/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh}"

if [ ! -x "$NODE" ]; then
  echo "Electron executable not found: $NODE" >&2
  echo "Set DSH_NODE_EXECUTABLE to the DSH app executable." >&2
  exit 1
fi

mkdir -p "$OUT"

ELECTRON_RUN_AS_NODE=1 "$NODE" - "$INSTALL" "$OUT" <<'JS'
const fs = require('node:fs');
const path = require('node:path');

const install = process.argv[2];
const out = process.argv[3];
const pkgs = [
  '@deepseek-ai/dsh-deepseek-chat-import',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-session-persistence-jsonl',
  '@deepseek-ai/dsh-session-projection',
  '@deepseek-ai/dsh-session-projection-cache',
  '@deepseek-ai/dsh-workspace',
  '@deepseek-ai/dsh-client-ui-workspace',
  '@deepseek-ai/dsh-agent-instructions',
  '@deepseek-ai/dsh-client-ui-model-selection',
  '@deepseek-ai/dsh-client-ui-settings-models',
  '@deepseek-ai/dsh-llm-pi-ai',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-storage-domain',
  '@deepseek-ai/dsh-client-ui',
  '@deepseek-ai/dsh-client-connection',
];

fs.mkdirSync(out, { recursive: true });
let ok = 0;
let missing = 0;
for (const pkg of pkgs) {
  try {
    const pj = require.resolve(pkg + '/package.json', { paths: [install] });
    const dir = path.dirname(pj);
    const dest = path.join(out, pkg.replace('@deepseek-ai/', ''));
    fs.mkdirSync(dest, { recursive: true });
    for (const f of ['README.md', 'README.zh.md', 'package.json']) {
      const src = path.join(dir, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
    }
    console.log('copied', pkg);
    ok++;
  } catch (err) {
    console.error('missing', pkg, '-', err.message);
    missing++;
  }
}
console.log(`\n${ok} packages copied, ${missing} missing.`);
JS

echo "Docs written to: $OUT"
