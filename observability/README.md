# Observabilité ColdGuard sur le nœud K3s de laboratoire

La supervision utilise le namespace privé `monitoring`. Aucun Ingress ni port public
supplémentaire. Grafana interroge Prometheus et Loki. Prometheus vérifie le frontend
via Blackbox Exporter et collecte Actuator toutes les 30 secondes. Le kubelet expose
les séries CPU et mémoire du nœud et des conteneurs via HTTPS sur /metrics/resource.
Le compte Prometheus peut lire les métriques de tout le nœud, y compris avant
l’activation des autres environnements applicatifs.

## Avant installation

Vérifier le workflow Observabilité ColdGuard, ou exécuter
`bash observability/validate.sh` avec Python 3, PyYAML et Docker.
Le laboratoire nécessite K3s, Python 3.9+, OpenSSL et le stockage local-path.
Les six composants demandent 115 mCPU et 848 Mio. Les quatre PVC demandent
9 Gio. Prometheus conserve 48 h ou 2 GB de blocs, Loki 48 h. La rétention ne
constitue pas un quota disque. Les PVC locaux ne survivent pas à une destruction
de la VM. Surveiller le disque et la mémoire, notamment lors d'une montée de charge.

Dans AWS CloudShell, ouvrir une session administrative SSM sur le nœud K3s.

```bash
aws ssm start-session --region eu-north-1 --target i-03da800e3f965ebdd
```

Dans cette session, extraire les fichiers du commit validé. Remplacer la valeur de
REV par le SHA Git complet du commit ayant passé la CI.

```bash
REV=REMPLACER_PAR_LE_SHA_VALIDE
work=$(mktemp -d)
curl -fsSL --retry 3 "https://codeload.github.com/ZakariaJaouhari/ColdGuard-DevOps/tar.gz/$REV" -o "$work/src.tgz" &&
tar -xzf "$work/src.tgz" --strip-components=1 -C "$work" "ColdGuard-DevOps-$REV/observability" &&
cd "$work/observability"
sudo /usr/local/bin/kubectl top nodes
df -h /var/lib/rancher/k3s
sudo bash install.sh dev
```

Le script crée le namespace et les secrets avant le contrôle de capacité et le
dry-run serveur. Il conserve les environnements activés et la version applicative.
Le premier changement de MANAGEMENT_ADDRESS et SPRING_APPLICATION_JSON entraîne
un redémarrage du backend (stratégie Recreate, brève interruption). Ces variables
sont réservées à la supervision dans ce laboratoire. Vérifier leur absence avant
de personnaliser la configuration. Les politiques autorisent le port 9090 depuis
Prometheus et le port 8080 frontend depuis Blackbox. Conserver deny-all et le
contrôleur NetworkPolicy K3s actifs. Placer les activations recette et prod dans
une fenêtre de maintenance approuvée. Cette installation administrative est
indépendante du workflow de livraison des images et de son approbation prod.

Après deux minutes, contrôler les pods et les données.

```bash
sudo /usr/local/bin/kubectl -n monitoring get pods,pvc
sudo python3 -B check.py dev
```

Exécuter ensuite séparément `sudo bash install.sh recette` puis, après approbation,
`sudo bash install.sh prod`. Répéter les contrôles avec le namespace correspondant.
Après une réinstallation complète des manifestes applicatifs, réexécuter install.sh.
Si un backend ne redémarre pas après la première activation, et si ces deux variables
étaient initialement absentes, revenir à l'écoute locale avec
`sudo /usr/local/bin/kubectl -n dev set env deployment/backend MANAGEMENT_ADDRESS- SPRING_APPLICATION_JSON-`.
Retirer ensuite la cible de la supervision avant de conclure à une panne.

## Grafana et logs

Sur le nœud, lire le mot de passe initial en privé uniquement. Ne jamais le coller
dans un ticket, un journal ou une capture. Identifiant admin. Dans une session
enregistrée, utiliser un canal administrateur privé pour consulter le secret.

```bash
sudo /usr/local/bin/kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.password}' | base64 -d; echo
sudo /usr/local/bin/kubectl -n monitoring port-forward --address=127.0.0.1 svc/grafana 3000:3000
```

Laisser cette session ouverte. Sur le Mac authentifié avec un profil administrateur
SSM autorisé au transfert de ports, exécuter la commande suivante.

```bash
aws ssm start-session --region eu-north-1 --target i-03da800e3f965ebdd --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["13000"]}'
```

Ouvrir http://127.0.0.1:13000 puis Dashboards → ColdGuard. Les tableaux CPU et
mémoire et HTTP et disponibilité sont provisionnés automatiquement. Dans Explore,
choisir Loki et essayer `{namespace="dev",app=~"frontend|backend"}`. Alloy lit
les logs des pods par API avec des RoleBindings propres à chaque environnement.
Le filtre de lignes sensibles est préventif et incomplet. Limiter Grafana aux
administrateurs autorisés à consulter tous les environnements et ne jamais
journaliser de données patient ou de secrets. Les données restent partagées.

## Alerte et notification

Les tests promtool utilisent trois séries synthétiques, sans arrêt de service.
Ils vérifient la perte de collecte Spring après 2 min, les erreurs 5xx et la latence
après 5 min. Une sonde frontend et une alerte de perte du kubelet complètent le suivi.
Les alertes restent consultables dans Prometheus et Alertmanager sans notification
externe par défaut. Pour Slack, utiliser un webhook du canal de test prévu et lancer
`sudo bash install.sh dev --slack` depuis le nœud. Saisir le webhook au prompt masqué
dans une session privée. Le secret est monté dans Alertmanager uniquement. Le canal
reçoit les alertes de tous les environnements activés. Vérifier la réception et la
résolution avec un test explicitement autorisé. Les tests promtool ne contactent
aucun destinataire.

## Objectifs provisoires

Sur une fenêtre de 15 minutes avec du trafic représentatif et au moins 100 appels
API, exécuter `sudo python3 -B check.py dev --slo`. Le contrôle exige 30 échantillons
par sonde, un p95 serveur ≤ 500 ms sur /api/**, moins de 1 % de réponses 5xx et
au moins 99 % de succès des sondes frontend et des collectes Spring. L'absence de
séries ou un trafic insuffisant empêchent la validation. Ces sondes internes ne
mesurent ni la disponibilité externe TLS ni la disponibilité métier mensuelle.
Conserver la sortie datée, la version et le profil de charge. Les 401 des smoke
tests ne constituent pas un scénario métier représentatif.
