#!/usr/bin/env sh
# certbot deploy hook: copies a renewed certificate to where Redis reads it, readable by the
# Redis container's user (uid 999), and restarts Redis to load it. Clients reconnect on their
# own. Installed by the guide to /etc/letsencrypt/renewal-hooks/deploy/lumex-redis.sh
set -eu

HOST="$(cat /opt/lumex/redis-host)"
install -d -m 750 -o 999 -g 999 /opt/lumex/certs
install -m 644 -o 999 -g 999 "/etc/letsencrypt/live/$HOST/fullchain.pem" /opt/lumex/certs/fullchain.pem
install -m 600 -o 999 -g 999 "/etc/letsencrypt/live/$HOST/privkey.pem" /opt/lumex/certs/privkey.pem

if [ -f /opt/lumex/app/infra/vps/docker-compose.yml ]; then
  docker compose -f /opt/lumex/app/infra/vps/docker-compose.yml restart redis
fi
