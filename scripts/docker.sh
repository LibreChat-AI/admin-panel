#!/usr/bin/env bash
set -euo pipefail

container=$(docker run --detach --publish 127.0.0.1::3000 \
  --env SESSION_SECRET=ci-test-secret-do-not-use-in-production "${1:?Expected an image name}")

cleanup() {
  if (( $? != 0 )); then
    docker logs "$container" >&2
  fi
  docker rm --force "$container" >/dev/null
}
trap cleanup EXIT

for ((attempt = 0; attempt < 45; attempt++)); do
  status=$(docker inspect --format '{{.State.Status}}:{{.State.Health.Status}}' "$container")
  [[ "$status" == running:starting ]] || break
  sleep 1
done
if [[ "$status" != running:healthy ]]; then
  echo "Container failed to become healthy: $status" >&2
  exit 1
fi

base="http://$(docker port "$container" 3000/tcp)"
health=$(curl -fsS --max-time 5 "$base/health")
if [[ "$health" != ok ]]; then
  echo "Unexpected health response: $health" >&2
  exit 1
fi

html=$(curl -fsS --max-time 15 "$base/")
stylesheet='href="(/assets/[^"]+\.css)"'
if [[ ! "$html" =~ $stylesheet ]]; then
  echo "No stylesheet found in the application shell" >&2
  exit 1
fi

content_type=$(curl -fsS --max-time 10 -o /dev/null -w '%{content_type}' "$base${BASH_REMATCH[1]}")
if [[ "$content_type" != text/css* ]]; then
  echo "Unexpected stylesheet content type: $content_type" >&2
  exit 1
fi
