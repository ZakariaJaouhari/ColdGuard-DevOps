% ColdGuard
% Zakaria Jaouhari
% Livraison et supervision sur AWS

# Du capteur à l’alerte

- Un réfrigérateur transmet sa télémétrie via MQTT.
- Spring Boot traite les relevés et MySQL les conserve.
- Une interface web expose les données aux utilisateurs autorisés.
- Objectif opérationnel — détecter les incidents et revenir rapidement à une version stable.

# Architecture du laboratoire

![](architecture.png)

# Suivre une version en production

- Révision 5902551 validée par les jobs frontend, backend et Docker.
- Deux images identifiées par SHA dans GHCR.
- Recette automatique via OIDC et Session Manager.
- Approbation GitHub avant production.
- Retour arrière en recette mesuré à 34,2 s pour un objectif de 300 s.

# Trois environnements observés

- 24 contrôles réussis sur dev, recette et prod.
- Grafana affiche CPU, mémoire et disponibilité.
- Loki centralise les journaux via Alloy.
- Slack a reçu les trois alertes simulées et leurs résolutions.

# Dev | Faible charge sur 15 minutes

| Indicateur | Objectif | Observé |
|---|---:|---:|
| Lectures HTTP 200 | 150 | 150 |
| Latence P95 | ≤ 500 ms | 18,45 ms |
| Erreurs 5xx | < 1 % | 0 % |
| Sonde frontend | ≥ 99 % | 100 % |


# Limites et décisions

- Un nœud partagé, stockage local et faible marge CPU réservée.
- Docker validé sur le parcours historique. Compatibilité containerd en échec.
- HPA validé sur Docker. Les deux images passent le seuil critique sur 3b925b7. Le déploiement reste à vérifier.
- Recréation AWS réservée à une VM de test autorisée.

# Démonstration

1. Retrouver la révision déployée dans GitHub Actions.
2. Contrôler les pods et les métriques.
3. Corréler les graphiques avec les journaux.
4. Montrer les notifications Slack et le rollback chronométré.
