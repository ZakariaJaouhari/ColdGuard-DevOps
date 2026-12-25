#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if ! docker info >/dev/null 2>&1; then
  echo "Démarrage de Docker Desktop…"
  open -a Docker || { echo "Ouvre Docker Desktop puis relance ce script."; exit 1; }
  for i in {1..60}; do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
  docker info >/dev/null
fi
if [[ ! -e .env.mysql ]]; then
  password=$(openssl rand -hex 32)
  (set -C; printf 'COLDGUARD_DB_PASSWORD=%s\n' "$password" > .env.mysql)
fi
export COLDGUARD_DB_PASSWORD
COLDGUARD_DB_PASSWORD=$(sed -n 's/^COLDGUARD_DB_PASSWORD=//p' .env.mysql)
[[ "$COLDGUARD_DB_PASSWORD" =~ ^[a-f0-9]{64}$ ]] || { echo "Format de .env.mysql invalide"; exit 1; }
docker compose -f compose.mysql.yaml up -d --wait --wait-timeout 150 mysql
docker compose -f compose.mysql.yaml exec -T mysql sh -c 'MYSQL_PWD=$MYSQL_PASSWORD mysql --protocol=TCP -h127.0.0.1 -u"$MYSQL_USER" "$MYSQL_DATABASE" -e "SELECT DATABASE(), CURRENT_USER(), VERSION();"'
export MYSQL_HOST=127.0.0.1 MYSQL_PORT=13306 MYSQL_DATABASE=hospital_fridge_db
export MYSQL_USER=coldguard MYSQL_PASSWORD="$COLDGUARD_DB_PASSWORD"
export SPRING_DATASOURCE_URL="jdbc:mysql://127.0.0.1:13306/hospital_fridge_db?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
export SPRING_DATASOURCE_USERNAME="$MYSQL_USER" SPRING_DATASOURCE_PASSWORD="$MYSQL_PASSWORD"
export MQTT_ENABLED=false SERVER_ADDRESS=127.0.0.1 SERVER_PORT=8080
jar=backend/target/hospital-fridge-backend-0.0.1-SNAPSHOT.jar
if [[ ! -f "$jar" || backend/pom.xml -nt "$jar" || -n $(find backend/src/main -newer "$jar" -print -quit) ]]; then
  mvn_bin=$(command -v mvn || find "$HOME/.m2/wrapper/dists" -type f -name mvn | head -1)
  "${mvn_bin:?Maven introuvable}" -f backend/pom.xml package
fi
exec java -jar "$jar" --spring.profiles.active=dev
