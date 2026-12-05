#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_ROOT/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: Falta $ENV_FILE. Copia .env.example a .env y configura DEPLOY_HOST, DEPLOY_USER y DEPLOY_SSH_KEY." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${DEPLOY_HOST:?DEPLOY_HOST es obligatorio en .env}"
: "${DEPLOY_USER:=root}"
: "${DEPLOY_SSH_KEY:=~/.ssh/id_ed25519}"
: "${DEPLOY_DIR:=/opt/pulso-ine-mcp}"
: "${PORT:=4180}"
: "${DEPLOY_PUBLIC_HOST:=0.0.0.0}"

SSH_KEY_EXPANDED="${DEPLOY_SSH_KEY/#\~/$HOME}"
SSH_OPTS=(-i "$SSH_KEY_EXPANDED" -o BatchMode=yes -o StrictHostKeyChecking=accept-new)
REMOTE="${DEPLOY_USER}@${DEPLOY_HOST}"

echo "==> [1/4] Preparando directorio aislado $DEPLOY_DIR en VPS..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '$DEPLOY_DIR'"

echo "==> [2/4] Sincronizando código fuente (sin tocar otros servicios)..."
rsync -avz --delete \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude '.env' \
  --exclude '.venv-ine-mcp' \
  --exclude 'dist' \
  --exclude 'coverage' \
  --exclude 'playwright-report' \
  --exclude 'test-results' \
  --exclude 'src/domain/data/municipios-ine.json' \
  -e "ssh -i $SSH_KEY_EXPANDED -o BatchMode=yes -o StrictHostKeyChecking=accept-new" \
  "$REPO_ROOT/" "${REMOTE}:${DEPLOY_DIR}/"

echo "==> [3/4] Instalando dependencias, compilando y configurando es-ine/mcp + PM2..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "bash -s" <<EOF
set -euo pipefail
cd "$DEPLOY_DIR"

npm ci --no-audit --no-fund
npm run build

if [[ ! -x "$DEPLOY_DIR/.venv-ine-mcp/bin/pip" ]]; then
  rm -rf "$DEPLOY_DIR/.venv-ine-mcp"
  python3 -m venv "$DEPLOY_DIR/.venv-ine-mcp"
  "$DEPLOY_DIR/.venv-ine-mcp/bin/pip" install --quiet --upgrade pip
  "$DEPLOY_DIR/.venv-ine-mcp/bin/pip" install --quiet "git+https://github.com/es-ine/mcp.git"
fi

cat > "$DEPLOY_DIR/.env" <<ENVEOF
PORT=$PORT
HOST=$DEPLOY_PUBLIC_HOST
INE_DATA_MODE=mcp
INE_MCP_COMMAND=$DEPLOY_DIR/.venv-ine-mcp/bin/python
INE_MCP_ARGS=-m,ine_mcp.server
INE_MCP_TIMEOUT_MS=45000
INE_CACHE_TTL_SECONDS=900
ENVEOF
chmod 600 "$DEPLOY_DIR/.env"

cat > "$DEPLOY_DIR/ecosystem.config.cjs" <<PM2EOF
module.exports = {
  apps: [
    {
      name: 'pulso-ine-mcp',
      script: 'dist/interfaces/web/main.js',
      cwd: '$DEPLOY_DIR',
      env: {
        NODE_ENV: 'production',
        PORT: '$PORT',
        HOST: '$DEPLOY_PUBLIC_HOST',
        INE_DATA_MODE: 'mcp',
        INE_MCP_COMMAND: '$DEPLOY_DIR/.venv-ine-mcp/bin/python',
        INE_MCP_ARGS: '-m,ine_mcp.server',
        INE_MCP_TIMEOUT_MS: '45000',
        INE_CACHE_TTL_SECONDS: '900'
      }
    }
  ]
};
PM2EOF

pm2 startOrReload "$DEPLOY_DIR/ecosystem.config.cjs" --update-env
pm2 save
EOF

echo "==> [4/4] Verificando HTTP 200 post-deploy en el VPS..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "sleep 2 && curl -fsS http://127.0.0.1:${PORT}/api/health && echo ''"
echo "✅ Despliegue aislado de pulso-ine-mcp completado."
