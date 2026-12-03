#!/usr/bin/env bash
# Run inside the unpacked release directory on the VPS.
set -euo pipefail
umask 077
export RELEASE_SHA="${1:?missing commit SHA}"
[[ "$RELEASE_SHA" =~ ^[0-9a-f]{40}$ ]]
root="$HOME/officetemp"
exec 9>"$root/deploy.lock"
flock -w 600 9
docker_cli=(docker)
if ! docker info >/dev/null 2>&1; then
  if sudo -n docker info >/dev/null 2>&1; then
    docker_cli=(sudo -n docker)
  else
    echo "The SSH user cannot reach Docker directly or through sudo -n docker. Check the Docker service and the deploy user's access." >&2
    exit 1
  fi
fi
envfile="$root/production.env"
if [[ ! -e "$envfile" ]]; then
  if "${docker_cli[@]}" volume inspect officetemp_pgdata >/dev/null 2>&1; then
    echo "Restore production.env for the existing database before deploying." >&2
    exit 1
  fi
  temp=$(mktemp "$root/.env.XXXXXX")
  printf 'POSTGRES_PASSWORD=%s\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 48)" > "$temp"
  mv "$temp" "$envfile"
fi
# sudo can drop RELEASE_SHA from the environment.
printf 'RELEASE_SHA=%s\n' "$RELEASE_SHA" > "$PWD/release-tag.env"
compose=("${docker_cli[@]}" compose --env-file "$envfile" --env-file "$PWD/release-tag.env" -f compose.vps.yml)
"${compose[@]}" config --quiet
"${compose[@]}" build api web
"${compose[@]}" up -d --wait db redis
# Back up the current schema and rows before applying the release's migrations.
backup="$root/pre-migration.sql.gz"
tmpdump=$(mktemp "$root/.dump.XXXXXX")
trap 'rm -f "$tmpdump"' EXIT
"${compose[@]}" exec -T db pg_dump -U docsaas docsaas | gzip > "$tmpdump"
mv "$tmpdump" "$backup"
"${compose[@]}" run --rm --no-deps -T api alembic upgrade head
"${compose[@]}" up -d --no-build --wait --wait-timeout 180
curl -fsS --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:92/login -o /dev/null
curl -fsS http://127.0.0.1:92/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"] == "ok"'
ln -sfnT "$PWD" "$root/current"
