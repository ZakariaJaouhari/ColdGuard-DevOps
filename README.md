# ColdGuard

ColdGuard suit les réfrigérateurs hospitaliers, leurs relevés de température et les alertes. Le backend Spring Boot reçoit la télémétrie MQTT, conserve les données dans MySQL et expose une API REST et un canal WebSocket. Le tableau de bord utilise React, TypeScript et Vite.

## Démarrage local

Installer Java 17, Maven 3.9, MySQL 8, Node.js 22 et npm. Utiliser une base de développement vide et un compte MySQL dédié disposant des droits sur cette base. Au démarrage, Hibernate met à jour le schéma et le projet peut charger des données de démonstration.

Dans un terminal Bash à la racine du dépôt, lancer le backend sans capteur. Adapter le nom de la base et le compte si nécessaire.

```bash
cd backend
export SPRING_DATASOURCE_URL='jdbc:mysql://localhost:3306/hospital_fridge_db?serverTimezone=UTC'
export SPRING_DATASOURCE_USERNAME=coldguard
read -rsp 'Mot de passe MySQL ' SPRING_DATASOURCE_PASSWORD
export SPRING_DATASOURCE_PASSWORD
export MQTT_ENABLED=false
mvn spring-boot:run
```

Dans un deuxième terminal à la racine du dépôt, lancer le tableau de bord.

```bash
cd frontend
npm ci
npm run dev
```

Ouvrir [ColdGuard](http://localhost:5173). Pour changer l’API, définir `VITE_API_URL` dans `frontend/.env.local`. La valeur par défaut est `http://localhost:8080/api`. Le client en déduit l’adresse WebSocket `ws://localhost:8080/ws`. Les variables Vite sont visibles dans le navigateur. Ne jamais y placer de secret.

## Vérification initiale

- Ouvrir la page de connexion et vérifier son affichage.
- Exécuter `curl -i http://localhost:8080/api/fridges` sans jeton. Le statut attendu est 401.
- Avec un compte de démonstration autorisé, vérifier la liste des réfrigérateurs et ouvrir l’historique.
- Pour vérifier les compilations, exécuter `(cd backend && mvn verify)` puis `(cd frontend && npm ci && npm run build)`.

Pour recevoir les mesures, relancer le backend avec `MQTT_ENABLED=true`, renseigner `MQTT_BROKER_URL`, `MQTT_USERNAME` et `MQTT_PASSWORD` dans l’environnement. Le sujet par défaut est `hospital/fridges/+/telemetry`. Sans broker, le test local ne couvre pas la réception de nouvelles mesures.

## Contributions

Créer une branche depuis `develop` et proposer une pull request vers cette branche. Préparer les versions sur `release`, puis fusionner la version validée dans `main`. Reporter les correctifs de version dans `develop`.
