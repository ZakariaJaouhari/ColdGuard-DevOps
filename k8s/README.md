# ColdGuard sur Kubernetes

Ces manifests Kustomize ciblent un cluster K3s dédié avec les composants intégrés
Traefik, CoreDNS, Metrics Server, le contrôleur NetworkPolicy et une StorageClass
par défaut. Ils ne modifient ni la VM Compose ni son volume. Le déploiement
sur un autre cluster demande de vérifier les labels des contrôleurs et le CNI.
Le cluster de test est distinct du serveur AWS existant.

## Validation locale et CI

Depuis la racine du dépôt, installer kubectl, Python 3 et PyYAML puis exécuter

```bash
python3 k8s/verify.py
bash k8s/lab.sh
```

En local, le laboratoire utilise Docker en mode privilégié sur une machine Linux jetable,
les ports locaux 16443 et 18443 et un kubeconfig temporaire. Il supprime
uniquement son propre conteneur à la sortie, volumes de test compris.
Dans GitHub Actions, le workflow Kubernetes ColdGuard valide les manifestes,
MQTT et l’isolation avec Docker, le moteur du cluster AWS. Le workflow
Compatibilité K3s containerd exécute le même laboratoire séparément sur les
push et les pull requests qui touchent Kubernetes. Son résultat reste visible
même en cas d’échec. Les règles de branche déterminent les contrôles requis.

Chaque laboratoire lance K3s sur un runner GitHub jetable. Il vérifie le SHA-256
du binaire et expose Traefik sur la boucle locale via port-forward. Les trois namespaces,
y compris celui nommé prod, utilisent des données de test et des certificats
éphémères. Aucune identité AWS et aucun secret du cluster réel ne sont requis.
Les images GHCR du commit bd0e3e4 doivent être accessibles et le nœud x86_64.

Le test vérifie le HTTPS avec le certificat attendu, la réponse 401 de
/api/fridges, les abonnements MQTT et le fonctionnement de Metrics Server.
Le script isolation.sh teste les droits de l'observateur par impersonation
et exige des connexions locales réussies vers MySQL et MQTT ainsi que des
refus sur les quatre services dans les six directions entre namespaces.
Il utilise les IP des pods pour éviter les faux succès dus au DNS.

## Déploiement sur un cluster existant

Vérifier la cible avec kubectl config get-contexts. Adapter dans chaque
répertoire entry.yaml (règle et TLS) et kustomization.yaml (CORS) aux noms
DNS réels. Les noms coldguard.test sont réservés au laboratoire. Utiliser
un certificat et une clé PEM correspondants par environnement, hors dépôt.

```bash
export COLDGUARD_CONTEXT=mon-cluster
export TLS_CERT=/chemin/dev/fullchain.pem TLS_KEY=/chemin/dev/privkey.pem
bash k8s/deploy.sh dev
```

Répéter avec les certificats adaptés pour recette puis prod. Utiliser OpenSSL
3 et un compte autorisé à gérer ces namespaces. Sur K3s, conserver Metrics
Server activé. Le script vérifie son déploiement, la classe Traefik et le
stockage. Après déploiement des trois environnements, exécuter

```bash
bash k8s/isolation.sh
```

Les Secrets app-credentials et mysql-admin sont générés aléatoirement au premier
déploiement et conservés lors des suivants. Les sauvegarder dans un coffre,
activer le chiffrement des Secrets au repos et restreindre les accès au cluster.
Ne jamais régénérer le mot de passe d'un PVC existant sans migration MySQL.
Le compte observer a un rôle de lecture limité au namespace. Les pods applicatifs
ne montent aucun jeton Kubernetes. Le namespace applique le profil restricted.

## Limites de cette configuration

- Chaque MySQL a son propre PVC de 5 Gi et son schéma initial. Le SQL ne migre
  pas une base existante. Aucun import des données Compose n'est effectué.
  Le stockage local K3s ne fournit pas de réplication entre nœuds.
- Seul dev utilise les comptes de démonstration. Prévoir les comptes métier
  et les sauvegardes pour les autres environnements.
- Seul Traefik atteint les ports web des pods. Il distribue /api et /ws
  directement à Spring et le reste à Nginx. Chaque broker MQTT est interne
  et authentifié. Les capteurs externes nécessitent un accès dédié.
- TLS termine à l'Ingress. Les flux internes MQTT et HTTP restent en clair.
  MySQL utilise REQUIRED avec son certificat généré. Pour la production réelle,
  fournir une CA de confiance et passer à VERIFY_IDENTITY.
- Le HPA ajuste le frontend entre 1 et 4 répliques avec une cible CPU de 70 %.
  Le backend reste unique pour éviter les doubles traitements MQTT et conserver
  les sessions WebSocket. Les stratégies Recreate peuvent interrompre le service.

La [procédure de déploiement continu et de rollback](cd/README.md) décrit les accès OIDC et la promotion en production.

## Reproduire la compatibilité containerd

Le workflow containerd utilise par défaut le laboratoire Linux jetable de
`bash k8s/lab.sh`. Docker héberge le nœud K3s privilégié. Le script vérifie
que le kubelet utilise containerd avant de tester les trois namespaces.
Le workflow Docker reste natif. Les deux parcours utilisent les mêmes
assertions HTTPS, MQTT, RBAC, réseau et rollback.

Pour reproduire le problème spécifique au runner Ubuntu, lancer manuellement
Compatibilité K3s containerd avec native activé. Sur le job 161346382531,
AppArmor a refusé SIGTERM entre les profils empilés de mysqld et containerd
puis la sonde de démarrage a redémarré MySQL. Le succès du laboratoire
conteneurisé ne démontre pas la résolution du conflit natif.
