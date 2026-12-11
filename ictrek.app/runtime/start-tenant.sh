#!/usr/bin/env bash
set -euo pipefail
distribution=/usr/local/lib/openchamber
umask 077
export PATH="/usr/local/office-python/bin:$PATH"
mkdir -p "$HOME/workspace" "$XDG_CONFIG_HOME/opencode/skills"
for skill in vos-platform office-documents reimbursement hybrag; do
  ln -sfn "$distribution/vos-skills/$skill" "$XDG_CONFIG_HOME/opencode/skills/$skill"
done
node "$distribution/vos/model-config.mjs"
node "$distribution/vos/model-config.mjs" --watch &
export OPENCHAMBER_OPENCODE_HOSTNAME="$VH_TENANT_IP"
node "$distribution/vos/im-bots.mjs" &
cd "$HOME/workspace"
exec node "$distribution/packages/web/build/bin/cli.js" serve --foreground \
  --host "$VH_TENANT_IP" --port "$PORT"
