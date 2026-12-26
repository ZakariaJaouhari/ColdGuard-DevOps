#!/usr/bin/env bash
# Run as root on the test VM. Transfer the archive separately before replacing it.
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 2 && $2 == /* ]] || { echo "sudo bash stack-transfer.sh backup|restore /chemin/archive.tgz"; exit 2; }
archive=$2
mountpoint -q /var/lib/docker
docker compose version
case "$1" in
  backup)
    cd /opt/coldguard
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    cp compose.yaml .env "$work/"
    mkdir "$work/docker"
    cp docker/mosquitto.conf "$work/docker/"
    docker compose exec -T mysql sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump --single-transaction --no-tablespaces --skip-lock-tables --set-gtid-purged=OFF -u"$MYSQL_USER" "$MYSQL_DATABASE"' > "$work/data.sql"
    grep -q '^CREATE TABLE' "$work/data.sql"
    (set -C; tar -C "$work" -czf - . > "$archive")
    tar -tzf "$archive" >/dev/null
    if command -v sha256sum >/dev/null; then sha256sum "$archive"; else shasum -a 256 "$archive"; fi
    ;;
  restore)
    # Only restore a trusted, verified archive on a fresh VM.
    [[ ! -e /opt/coldguard ]]
    [[ -z $(docker volume ls -q) && -z $(docker ps -aq) ]]
    mkdir -m700 /opt/coldguard
    cd /opt/coldguard
    tar -xzf "$archive"
    chmod 600 .env data.sql
    # Mosquitto runs as a non-root user and reads this individual bind mount.
    chmod 644 docker/mosquitto.conf
    grep -q '^CREATE TABLE' data.sql
    docker compose config -q
    docker compose up -d --wait --wait-timeout 180 mysql
    docker compose exec -T mysql sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"' < data.sql
    docker compose up -d --no-build --wait --wait-timeout 240
    curl -fsS http://127.0.0.1:8088/ >/dev/null
    docker compose exec -T backend curl -fsS http://localhost:9090/actuator/health
    rm data.sql
    ;;
  *) exit 2 ;;
esac
