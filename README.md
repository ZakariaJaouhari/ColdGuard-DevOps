# ColdGuard

ColdGuard suit les réfrigérateurs hospitaliers, leurs relevés de température et les alertes. Le backend Spring Boot reçoit la télémétrie MQTT, conserve les données dans MySQL et expose une API REST et un canal WebSocket. Le tableau de bord utilise React, TypeScript et Vite.

## Lancer les quatre services avec Docker Compose

Utiliser Docker Desktop ou Docker Engine avec Compose v2. Depuis la racine du dépôt, créer une fois le secret local si le script MySQL ne l’a pas déjà créé. Garder le fichier pour les démarrages suivants.

```bash
if [ ! -e .env.mysql ]; then
  (umask 077; printf 'COLDGUARD_DB_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env.mysql)
fi
docker compose --env-file .env.mysql up -d --build --wait --wait-timeout 240
docker compose --env-file .env.mysql ps
```

Ouvrir [ColdGuard sur le port 8088](http://localhost:8088). Pour changer le port, définir `COLDGUARD_PORT` avant le lancement. Cette pile locale utilise le profil `dev`. Elle inclut les comptes de démonstration et un broker MQTT anonyme sur le réseau interne. Ne pas la déployer telle quelle en production.

| Service | Rôle et accès |
|---|---|
| frontend | Nginx sert React, renvoie les routes du navigateur vers `index.html` et relaie `/api` et `/ws` vers Spring Boot. Seul ce service publie un port sur 127.0.0.1. |
| backend | Spring Boot sur le réseau web et le réseau de données. Le contrôle de santé interroge Actuator sur la boucle locale du conteneur. |
| mysql | MySQL 8.4, volume nommé `coldguard-dev_mysql_data` monté dans `/var/lib/mysql`. |
| mqtt | Mosquitto 2 sur le réseau de données, port interne 1883. |

Le volume de cette pile est indépendant du volume du script `demarrer-mysql.sh`. Les données de cet autre environnement ne sont pas importées. Pour arrêter la pile en conservant les mesures, exécuter `docker compose --env-file .env.mysql down` sans l’option `-v`. Pour diagnostiquer un démarrage, exécuter `docker compose --env-file .env.mysql logs --tail 80 backend`.

### Test de communication et de persistance

Avec Node.js 22 et Docker en marche, exécuter depuis la racine du dépôt la même vérification que GitHub Actions.

```bash
node scripts/test-docker.mjs
```

Le test crée son propre projet Compose et utilise le port 18088, modifiable avec `COLDGUARD_TEST_PORT`. Il vérifie les UID non root, la configuration Nginx, les fichiers React, le refus HTTP 401, la connexion et une mesure MQTT reçue via STOMP/WebSocket puis relue par REST. Il recrée les conteneurs et vérifie que la même mesure a persisté. Seul le volume temporaire du projet de test est supprimé à la fin.

## Environnements

Choisir un seul profil avec `SPRING_PROFILES_ACTIVE`. Le profil par défaut est `dev`. L’ancien profil `mysql` reste un alias de développement.

| Profil | Base MySQL par défaut | Abonnement MQTT | Schéma et données |
|---|---|---|---|
| dev | hospital_fridge_db | hospital/dev/fridges/+/telemetry | Mise à jour et données de démonstration |
| recette | hospital_fridge_recette | hospital/recette/fridges/+/telemetry | Validation du schéma existant |
| prod | hospital_fridge_prod | hospital/prod/fridges/+/telemetry | Validation du schéma existant |

En recette et en production, provisionner le schéma et les utilisateurs avant le démarrage. Aucun compte de démonstration n’est créé. Utiliser des comptes MySQL distincts avec des droits limités à la base de chaque profil. Côté broker, limiter les droits de publication et de lecture au préfixe de l’environnement. Les profils ne créent ni les droits ni les bases sur les serveurs.

### Paramètres du backend

Injecter les variables dans le processus Java. Spring Boot ne charge pas automatiquement un fichier `.env`. Utiliser le gestionnaire de secrets du déploiement pour les mots de passe.

| Variables | Utilisation |
|---|---|
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE` | Hôte, port (3306) et base. Un nom personnalisé doit finir par `_dev`, `_recette` ou `_prod` selon le profil. La base locale historique est aussi acceptée en dev. |
| `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_SSL_MODE` | Identifiants dédiés. TLS avec vérification du serveur par défaut hors dev. |
| `MQTT_ENABLED`, `MQTT_BROKER_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD` | Fournir les trois paramètres de connexion hors dev si MQTT est actif. Utiliser un broker TLS en déploiement. |
| `MQTT_TOPIC`, `MQTT_CLIENT_ID` | Filtre de forme `prefixe/profil/fridges/+/telemetry` et préfixe de l’identifiant client. |
| `MQTT_CONNECTION_TIMEOUT_SECONDS`, `MQTT_KEEP_ALIVE_SECONDS` | Délais de connexion et de maintien en secondes, par défaut 10 et 30. |
| `CORS_ALLOWED_ORIGINS` | Origines HTTP(S) exactes séparées par des virgules, sans chemin ni joker. Liste commune à REST et WebSocket, obligatoire hors dev. |
| `SERVER_PORT`, `MANAGEMENT_PORT`, `MANAGEMENT_ADDRESS` | API sur 8080 et supervision sur 127.0.0.1:9090 par défaut. |

**Migration des capteurs** — Remplacer l’ancien topic sans profil sur chaque émetteur. Par exemple, publier les mesures du capteur `FRIDGE-001` de recette sur `hospital/recette/fridges/FRIDGE-001/telemetry` avec le même `deviceId` dans le JSON. Les messages hors abonnement ou avec un identifiant incohérent sont ignorés.

## Démarrage local

Installer Java 17, Maven 3.9, Node.js 22 et npm. Sur Mac avec Docker Desktop, lancer `./demarrer-mysql.sh` à la racine. Ce script démarre MySQL sur le port 13306 avec un volume persistant, conserve le mot de passe dans `.env.mysql` et lance le backend dev sans MQTT.

Pour une instance MySQL 8 existante, préparer une base de développement et un compte dédié, puis lancer dans Bash cette alternative au script Docker.

```bash
cd backend
export SPRING_PROFILES_ACTIVE=dev MYSQL_HOST=127.0.0.1 MYSQL_PORT=3306
export MYSQL_DATABASE=hospital_fridge_db MYSQL_USER=coldguard MQTT_ENABLED=false
read -rsp 'Mot de passe MySQL ' MYSQL_PASSWORD
export MYSQL_PASSWORD
mvn spring-boot:run
```

Dans un deuxième terminal à la racine du dépôt, lancer le tableau de bord.

```bash
cd frontend
npm ci
npm run dev
```

Ouvrir [ColdGuard](http://localhost:5173). Vite utilise `http://localhost:8080/api` en développement et `/api` sur l’origine de la page après compilation. Le client déduit `/ws` avec le protocole WS ou WSS. Pour des adresses indépendantes, définir `VITE_API_URL` et `VITE_WS_URL` avant compilation, par exemple dans `frontend/.env.recette.local` ou `frontend/.env.prod.local` sur le modèle de `frontend/.env.example`. Ne pas y placer de secrets. Exécuter `npm run build -- --mode recette` ou `npm run build -- --mode prod`. Si les chemins restent relatifs, configurer le proxy pour REST et la mise à niveau WebSocket.

## Supervision

Depuis la machine qui exécute Java, contrôler Actuator puis l’export Micrometer.

```bash
curl -fsS http://127.0.0.1:9090/actuator/health
curl -fsS http://127.0.0.1:9090/actuator/prometheus | grep '^jvm_memory_used_bytes'
```

Configurer Prometheus avec le chemin `/actuator/prometheus` et la cible `127.0.0.1:9090` si le collecteur partage le réseau local du processus. Les métriques portent les étiquettes `environment` et `application`. Garder le port de supervision privé, les points de terminaison ne demandent pas de connexion.

## Vérification initiale

- Ouvrir la page de connexion et vérifier son affichage.
- Exécuter `curl -i http://localhost:8080/api/fridges` sans jeton. Le statut attendu est 401.
- Avec un compte de démonstration autorisé, vérifier la liste des réfrigérateurs et ouvrir l’historique.
- Pour vérifier les compilations, exécuter `(cd backend && mvn verify)` puis `(cd frontend && npm ci && npm run build)`.

## Tests et couverture

Depuis la racine du dépôt, exécuter les tests avec Java 17, Maven et Node.js 22.

```bash
(cd backend && mvn -Pcoverage verify)
(cd frontend && npm ci && npm test)
```

- **Backend** — JUnit et Mockito vérifient les seuils de température, la gestion des alertes et les messages MQTT simulés. MockMvc teste les routes REST avec le profil dev et une base H2 en mémoire. Aucun broker ou serveur MySQL externe n’est nécessaire pour ces tests.
- **JaCoCo** — Le profil Maven `coverage` produit `backend/target/site/jacoco/index.html` et `jacoco.xml` pendant la phase `verify`. Utiliser `mvn test` pour les tests seuls.
- **Frontend** — `npm test` lance Vitest via `npm exec` avec une version fixée, téléchargée au premier lancement. Les tests vérifient le rendu React côté serveur, le formulaire de connexion et la gestion des sessions. Ils simulent le stockage et les réponses HTTP.
- **GitHub Actions** — Chaque push et pull request déclenche les tests, la compilation et le test Docker. Télécharger l’artefact `coldguard-tests-backend` pour consulter les rapports JaCoCo et Surefire. Le workflow peut aussi être lancé manuellement.

## Intégration continue et publication GHCR

Le workflow `.github/workflows/verification.yml` lance en parallèle Maven, React et le test Docker à chaque push de branche, pull request ou lancement manuel. Les rapports téléchargeables sont `coldguard-tests-backend` (JaCoCo et Surefire) et `coldguard-tests-frontend` (JUnit XML de Vitest).

Sur un push vers `develop`, `release` ou `main`, le job `publish` attend la réussite des trois jobs. Il charge les deux images testées par Compose depuis l’artefact temporaire de cette exécution. Lui seul dispose du droit `packages: write` et s’authentifie avec `GITHUB_TOKEN`. Les pull requests, branches de travail et lancements manuels ne publient aucune image.

Le tag est le SHA Git complet du push. Les labels OCI indiquent le dépôt source et la révision. Le résumé du job contient les références publiées. Remplacer la valeur de `SHA` par celle du push validé sur la branche cible.

```bash
SHA=$(git rev-parse HEAD)
docker pull "ghcr.io/zakariajaouhari/coldguard-backend:$SHA"
docker pull "ghcr.io/zakariajaouhari/coldguard-frontend:$SHA"
```

Pour un paquet privé, se connecter à GHCR avec un compte disposant du droit de lecture. Si un paquet du même nom existe déjà, vérifier que le dépôt a accès en écriture à ce paquet. La publication ne déploie pas les conteneurs.

## Contributions

Créer une branche depuis `develop` et proposer une pull request vers cette branche. Préparer les versions sur `release`, puis fusionner la version validée dans `main`. Reporter les correctifs de version dans `develop`.

## Infrastructure AWS

Le [guide Terraform de test](infra/README.md) détaille les modules réseau et calcul, le stockage de l’état, la vérification du serveur et les commandes de recréation. Le déploiement est manuel et distinct de la publication des images GHCR.

## Kubernetes

Les [manifests et tests Kubernetes](k8s/README.md) couvrent dev, recette et prod
sur un cluster K3s distinct du déploiement Docker Compose.

### Observabilité Kubernetes

Voir le [guide de supervision ColdGuard](observability/README.md) pour installer
Prometheus, Grafana, Loki, Alloy, Blackbox Exporter et Alertmanager sur K3s,
vérifier les alertes et mesurer les objectifs de performance.
