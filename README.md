# ColdGuard

ColdGuard suit les réfrigérateurs hospitaliers, leurs relevés de température et les alertes. Le backend Spring Boot reçoit la télémétrie MQTT, conserve les données dans MySQL et expose une API REST et un canal WebSocket. Le tableau de bord utilise React, TypeScript et Vite.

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

## Contributions

Créer une branche depuis `develop` et proposer une pull request vers cette branche. Préparer les versions sur `release`, puis fusionner la version validée dans `main`. Reporter les correctifs de version dans `develop`.
