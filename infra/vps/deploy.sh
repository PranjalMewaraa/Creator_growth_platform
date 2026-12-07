#!/usr/bin/env sh
# Updates the worker to the latest commit on the deployed branch and restarts it.
# Run on the server: /opt/lumex/app/infra/vps/deploy.sh
set -eu

cd /opt/lumex/app
git fetch --quiet origin
git reset --hard "origin/${DEPLOY_BRANCH:-main}"

cd infra/vps
docker compose build worker
docker compose up -d
docker image prune -f >/dev/null

echo "Deployed $(git rev-parse --short HEAD). Following the worker log; Ctrl+C to stop watching."
docker compose logs -f --tail=20 worker
