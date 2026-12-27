# Registre de preuves du 27 décembre 2026

actions.csv contient les statuts GitHub consultés. Les observations ci-dessous sont retranscrites depuis les sorties SSM et les captures de la session. Les images originales restent à joindre depuis le Mac. Masquer les secrets, les identifiants de session et toute donnée patient.

| Pièce à conserver | Observation | Interprétation |
|---|---|---|
| GitHub à 16 h 55 | Déploiement 2 en attente de revue | Contrôle prod actif |
| Grafana à 17 h 44 | CPU et mémoire par pod et nœud | Séries présentes |
| Explore à 18 h 02 | Lectures 401 avant connexion | Instrumentation seulement |
| Terminal dev après authentification | 150/150 HTTP 200, p95 0,018453543 s, 5xx 0 | Charge légère |
| Slack à 18 h 29 puis 18 h 31 | HighErrors, HighLatency, BackendDown, puis résolutions | Livraison simulée |
| Terminal après activation prod | 8/8 par environnement, CPU 246m, RAM 4796Mi | État ponctuel |

## Démonstration de cinq minutes

- 0 à 1 min. Montrer actions.csv, le SHA, le job publish puis la revue prod.
- 1 à 2 min. Depuis la session SSM et le dossier observability, exécuter le bloc ci-dessous.
- 2 à 3 min. Dans Grafana, ouvrir CPU et mémoire puis HTTP et disponibilité. Ajuster la période au test. Si les données ont expiré, montrer les captures archivées.
- 3 à 4 min. Dans Explore, choisir Loki et filtrer sur `{namespace="dev",app="backend"}`. Montrer les six messages Slack datés.
- 4 à 5 min. Ouvrir le job 161224674908, expliquer la restauration en recette et conclure sur les limites du nœud unique. Aucune modification de production pendant la soutenance.

```bash
sudo /usr/local/bin/kubectl top nodes
sudo /usr/local/bin/kubectl get hpa -A
for ns in dev recette prod; do
  echo "$ns"
  sudo python3 -B check.py "$ns" || break
done
```
