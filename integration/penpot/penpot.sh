#!/usr/bin/env bash
# Start, stop and clean up the local Penpot used for LayerCode acceptance tests.
# Only resources of the compose projects named below are touched; the Docker daemon and any
# other containers, networks or volumes are left alone. isolated-test adds one counting-only
# iptables rule (comment "layercode-egress", no DROP) and removes it again on exit.
#
#   penpot.sh up | wait | status | restart | stop | down | clean | digests
#   penpot.sh test             real-Penpot acceptance run from this machine (needs Node and Chromium)
#   penpot.sh isolated-test    acceptance run on an internal Docker network with no external route
#   penpot.sh isolated-clean   remove the isolated project's containers, network and volumes
#
# PENPOT_VERSION (default 2.18) selects the image tag; PENPOT_PROJECT (default lcpenpot) the project.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
export PENPOT_VERSION="${PENPOT_VERSION:-2.18}"
project="${PENPOT_PROJECT:-lcpenpot}"
iso="${project}-isolated"
compose() { docker compose -p "$project" -f "$here/docker-compose.yml" "$@"; }
icompose() { docker compose -p "$iso" -f "$here/docker-compose.yml" -f "$here/docker-compose.isolated.yml" "$@"; }

wait_for() {
  for _ in $(seq 1 100); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' \
      -d '{}' http://localhost:9001/api/rpc/command/get-profile || true)
    [ "$code" = 200 ] && { echo "Penpot $PENPOT_VERSION is ready at http://localhost:9001"; return 0; }
    sleep 3
  done
  echo "Penpot did not become ready" >&2
  return 1
}

case "${1:-}" in
  up) compose up -d && wait_for ;;
  wait) wait_for ;;
  status) compose ps ;;
  # Backend first: the frontend's nginx resolves penpot-backend when it starts and exits if the
  # backend container is down at that moment (seen with Penpot 2.20 when both restart together).
  restart) compose restart penpot-backend && compose restart penpot-frontend && wait_for ;;
  stop) compose stop ;;
  down) compose down ;;
  clean) compose down --volumes --remove-orphans ;;
  digests)
    for image in $(compose config --images) nginx:1.27-alpine mcr.microsoft.com/playwright:v1.66.1-noble; do
      printf '%s %s\n' "$image" "$(docker image inspect --format '{{join .RepoDigests " "}}' "$image" 2>/dev/null || echo 'not present')"
    done
    ;;
  test)
    compose up -d && wait_for
    (cd "$repo" && npm run build && RESTART_CMD="$0 restart" ENV_LABEL="${ENV_LABEL:-local machine, Penpot on localhost}" node scripts/penpot-e2e.mjs)
    ;;
  isolated-test)
    (cd "$repo" && npm run build)
    # Serve a private copy: other tools rebuild dist/ and would pull it from under the bind mount.
    stage="$repo/coverage/isolated-plugin"
    mkdir -p "$stage" && find "$stage" -mindepth 1 -delete && cp -R "$repo/dist/." "$stage/"
    icompose up -d penpot-postgres penpot-valkey penpot-backend penpot-frontend penpot-exporter plugin-host
    icompose up -d --force-recreate plugin-host
    net="${iso}_penpot"
    subnet=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$net")
    echo "internal network $net ($subnet), internal=$(docker network inspect -f '{{.Internal}}' "$net")"
    # Isolation must come from the internal network alone, so probe before any host rule exists.
    icompose run --rm --entrypoint sh runner -c \
      'if getent hosts example.com >/dev/null; then echo "external DNS: RESOLVES (not isolated)"; exit 1; fi
       echo "external DNS: does not resolve"
       node -e "const s=require(\"net\").connect({host:\"1.1.1.1\",port:443,timeout:4000});s.on(\"connect\",()=>{console.log(\"direct connection: SUCCEEDED (not isolated)\");process.exit(1)});s.on(\"error\",(e)=>{console.log(\"direct connection: failed (\"+e.code+\")\");process.exit(0)});s.on(\"timeout\",()=>{console.log(\"direct connection: timed out\");process.exit(0)})"' \
      || { echo "the test network is not isolated; aborting" >&2; exit 1; }
    # Count (never drop) packets that try to leave the subnet; the rule is removed on any exit.
    rule=(DOCKER-USER -s "$subnet" ! -d "$subnet" -m comment --comment layercode-egress)
    counting=0
    if iptables -I "${rule[@]}" 2>/dev/null; then
      counting=1
      trap 'iptables -D "${rule[@]}" 2>/dev/null || true' EXIT
    fi
    commit=$(git -C "$repo" rev-parse HEAD 2>/dev/null || echo unknown)
    [ -z "$(git -C "$repo" status --porcelain 2>/dev/null)" ] || commit="${commit}+uncommitted-changes"
    status=0
    COMMIT="$commit" icompose run --rm runner || status=$?
    # A second run after restarting Penpot: new browser, new accounts, reinstall, still isolated.
    { icompose restart penpot-backend && icompose restart penpot-frontend; } || status=$?
    COMMIT="$commit" CYCLES=5 REPORT_FILE=/repo/coverage/penpot-isolated-after-restart.json icompose run --rm runner || status=$?
    if [ "$counting" = 1 ]; then
      iptables -L DOCKER-USER -v -n -x | awk '/layercode-egress/ {print "packets that tried to leave the isolated network: " $1}'
    else
      echo "iptables not available: outbound packets were not counted"
    fi
    icompose logs penpot-backend penpot-frontend penpot-exporter plugin-host > "$repo/coverage/penpot-isolated-server.log" 2>&1 || true
    exit "$status"
    ;;
  isolated-clean)
    icompose --profile test down --volumes --remove-orphans
    # Remove a counting rule left behind by an interrupted run (matched by its comment only).
    iptables -S DOCKER-USER 2>/dev/null | grep -- '--comment layercode-egress' | sed 's/^-A/-D/' |
      while read -r r; do eval "iptables $r"; done || true
    ;;
  *) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; exit 2 ;;
esac
