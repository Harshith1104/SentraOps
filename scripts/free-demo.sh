#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077
env_file=.env.free-demo

init() {
  local host=${1:-} admin mongo redis jwt ai webhook
  if [[ ! $host =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$ ]]; then
    echo "Provide the public DNS hostname without a scheme or port." >&2
    exit 2
  fi
  admin=$(openssl rand -hex 32)
  mongo=$(openssl rand -hex 32)
  redis=$(openssl rand -hex 32)
  jwt=$(openssl rand -hex 32)
  ai=$(openssl rand -hex 32)
  webhook=$(openssl rand -hex 32)
  (
    set -o noclobber
    cat > "$env_file" <<EOF
COMPOSE_WEB_ORIGINS=https://$host
COMPOSE_MONGO_URL=mongodb://sentraops_demo:$mongo@mongo:27017/sentraops_demo
COMPOSE_REDIS_URL=redis://:$redis@redis:6379
DEMO_MONGO_ADMIN_PASSWORD=$admin
DEMO_MONGO_PASSWORD=$mongo
DEMO_REDIS_PASSWORD=$redis
JWT_SECRET=$jwt
AI_SHARED_SECRET=$ai
WEBHOOK_ENCRYPTION_SECRET=$webhook
QUEUE_PREFIX=sentraops-free-demo
WEB_HOST_PORT=15173
EOF
  )
}

compose() {
  docker compose --project-name sentraops-free-demo --env-file "$env_file" \
    -f docker-compose.yml -f infrastructure/docker/hosted.compose.yml \
    -f infrastructure/docker/free-demo.compose.yml "$@"
}

backup() {
  local dir="${XDG_STATE_HOME:-$HOME/.local/state}/sentraops-free-demo" archive temp
  mkdir -p -- "$dir"
  (
    flock -n 9
    archive="$dir/$(date -u +%F).archive.gz"
    temp=$(mktemp "$dir/.backup.XXXXXXXX")
    cleanup() {
      rm -f -- "$temp"
      compose up -d --no-build --wait --wait-timeout 120 >&2
    }
    trap cleanup EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    compose stop web api worker
    compose exec -T mongo sh -ec '
      mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
        --authenticationDatabase admin --db sentraops_demo --archive --gzip
    ' > "$temp"
    gzip -t "$temp"
    mv -f -- "$temp" "$archive"
    find "$dir" -maxdepth 1 -type f -name '????-??-??.archive.gz' -mtime +6 -delete
    printf 'Database backup saved to %s\n' "$archive"
  ) 9>"$dir/backup.lock"
}

case "${1:-}" in
  init) init "${2:-}" ;;
  compose) shift; compose "$@" ;;
  backup) backup ;;
  *) echo "Usage: bash scripts/free-demo.sh {init HOSTNAME|compose ARGS...|backup}" >&2; exit 2 ;;
esac
