#!/usr/bin/env bash
# Start, stop and clean up the local Penpot used for LayerCode acceptance tests.
# Only resources of the compose projects named below are touched; the Docker daemon and any
# other containers, networks or volumes are left alone.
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
  restart) compose restart penpot-backend penpot-frontend && wait_for ;;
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
    icompose up -d penpot-postgres penpot-valkey penpot-backend penpot-frontend penpot-exporter plugin-host
    net="${iso}_penpot"
    subnet=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$net")
    echo "internal network $net ($subnet), internal=$(docker network inspect -f '{{.Internal}}' "$net")"
    # Count every packet that tries to leave the subnet (needs iptables on the Docker host).
    counting=0
    if iptables -I DOCKER-USER -s "$subnet" ! -d "$subnet" -m comment --comment layercode-egress -j DROP 2>/dev/null; then counting=1; fi
    commit=$(git -C "$repo" rev-parse HEAD 2>/dev/null || echo unknown)
    status=0
    COMMIT="$commit" icompose run --rm runner || status=$?
    # A second run after restarting Penpot: new browser, new accounts, reinstall, still isolated.
    icompose restart penpot-backend penpot-frontend
    COMMIT="$commit" CYCLES=5 REPORT_FILE=/repo/coverage/penpot-isolated-after-restart.json icompose run --rm runner || status=$?
    if [ "$counting" = 1 ]; then
      iptables -L DOCKER-USER -v -n -x | awk '/layercode-egress/ {print "packets that tried to leave the isolated network: " $1}'
      iptables -D DOCKER-USER -s "$subnet" ! -d "$subnet" -m comment --comment layercode-egress -j DROP
    else
      echo "iptables not available: outbound packets were not counted"
    fi
    icompose logs penpot-backend penpot-frontend penpot-exporter plugin-host > "$repo/coverage/penpot-isolated-server.log" 2>&1 || true
    exit "$status"
    ;;
  isolated-clean) icompose --profile test down --volumes --remove-orphans ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac
