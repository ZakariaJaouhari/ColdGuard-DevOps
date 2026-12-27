# Déploiement continu de ColdGuard

La CI publie les images backend et frontend sur GHCR avec le SHA Git complet.
Le job recette appelle deploiement.yml après publication depuis develop, release
ou main. Il rejette un commit dépassé sur sa branche. Les déploiements sont
sérialisés par environnement. Les changements de schéma, PVC, Secrets et
configuration initiale restent séparés du déploiement des images.

## Prérequis administrateur

1. Préparer un cluster K3s de confiance et installer les namespaces recette
   et prod avec [deploy.sh](../README.md). Utiliser les domaines réels et des
   certificats reconnus par le runner. Les répliques initiales doivent être
   disponibles. Le déploiement Compose sur EC2 ne fournit pas ce cluster.
2. Le runner doit joindre l'API Kubernetes et les deux Ingress par HTTPS.
   Utiliser le réseau privé des runners ou un runner dédié de confiance avec
   accès privé en adaptant runs-on. Ne pas ouvrir le port 6443 à Internet.
3. Configurer l'API K3s pour authentifier les jetons GitHub Actions.
   Ajouter les arguments ci-dessous à la liste kube-apiserver-arg existante
   sur chaque serveur, sans effacer les autres paramètres. Planifier le
   redémarrage des serveurs. Vérifier que GitHub émet les sujets attendus
   avant de créer les bindings. Si le dépôt utilise des sujets immuables ou
   personnalisés, adapter les deux noms précisément au format sub émis.

```yaml
kube-apiserver-arg:
  - oidc-issuer-url=https://token.actions.githubusercontent.com
  - oidc-client-id=coldguard-k3s
  - oidc-username-claim=sub
  - "oidc-username-prefix=github:"
  - oidc-required-claim=repository=ZakariaJaouhari/ColdGuard-DevOps
```

4. Avec le contexte administrateur vérifié et depuis la racine du dépôt,
   attribuer uniquement get et patch sur les deux Deployments applicatifs.

```bash
kubectl config current-context
for ns in recette prod; do
  kubectl -n "$ns" apply -f k8s/cd/rbac.yaml
  kubectl -n "$ns" apply -f "k8s/cd/$ns.yaml"
done
```

Un droit patch sur un Deployment permet de modifier son modèle de pod.
Restreindre les auteurs des workflows et protéger les branches de déploiement.
Pour un cluster de production, appliquer aussi une politique d'admission
limitant les changements aux images autorisées. Le rôle ne donne pas accès
directement aux Secrets, aux volumes ou aux autres namespaces.

## Configuration GitHub

- Créer les environnements recette et prod dans Settings → Environments.
  Restreindre recette à develop, release et main. Restreindre prod à main,
  activer Required reviewers, choisir un responsable et interdire sa propre
  approbation si un second responsable est disponible. La saisie manuelle
  fonctionne indépendamment de la disponibilité de cette règle GitHub.
- Dans chaque environnement, définir KUBE_SERVER (URL HTTPS du serveur),
  KUBE_CA_B64 (certificat public de l'autorité du cluster en base64 sur une
  ligne) et COLDGUARD_URL (origine HTTPS de cet environnement sans slash final).
  Les images GHCR doivent être lisibles publiquement comme celles du laboratoire.
  Aucun kubeconfig administrateur ni jeton permanent à enregistrer dans GitHub.
- Après vérification de ces protections et de la connectivité, définir la
  variable du dépôt COLDGUARD_CD_ENABLED à true. Les jobs restent ignorés
  tant que cette variable est absente. Relancer la CI par un push autorisé.
- Fusionner le workflow sur la branche par défaut pour accéder au bouton
  Run workflow. Pour promouvoir, choisir Déploiement ColdGuard, main, puis
  promouvoir-prod et recopier promouvoir-prod dans la confirmation. La dernière
  tentative de déploiement en recette de ce SHA doit avoir réussi. Approuver
  dans GitHub si la protection est activée. Conserver les anciens tags SHA
  sur GHCR et ne pas les réattribuer.

## Contrôle et restauration

Le script valide le déploiement actif et le HTML React puis attend HTTP 401 sur
/api/fridges sans identifiants. Après modification des deux images, il contrôle
les générations, le nombre de répliques disponibles et les mêmes réponses HTTPS.
En cas d'erreur il rétablit les images initiales et laisse le run en échec.
Une suppression du runner ou un arrêt forcé peut interrompre cette récupération.

Pour revenir manuellement à la paire précédente, sélectionner rollback-prod
ou rollback-recette depuis main et recopier ce choix. La dernière image est
mémorisée dans coldguard.io/previous-image sur chaque Deployment. Un rollback
manuel nécessite une première livraison réussie. Il ne restaure pas les données
et ne corrige pas une migration incompatible.

## Preuve des cinq minutes

Le workflow Kubernetes exécute lab.sh sur des clusters jetables. Après les tests
d'isolation, il remplace l'image du frontend de recette par un tag inexistant.
Le test exige ErrImagePull ou ImagePullBackOff, restaure le modèle précédent
et contrôle les deux images, les répliques et HTTPS. Le résumé GitHub affiche
la durée entre constat d'échec et fin des contrôles. Le test échoue dès
300 secondes, avec un budget interne de 270 secondes pour le rétablissement.
Le temps de détection, la file d'attente et les approbations sont exclus.
Le test mesure un échec de mise à jour avec ancien pod potentiellement encore
disponible. Il ne mesure pas une reprise après destruction du cluster.

```bash
python3 -B -m unittest discover -s k8s/cd
bash k8s/lab.sh
```

## Préparation assistée des environnements

Depuis un terminal de confiance, exécuter `python3 k8s/cd/environments.py`
pour contrôler les deux environnements. Le script accepte GH_TOKEN ou demande
le jeton localement sans l'afficher. Ne jamais le copier dans un message.
La lecture demande accès aux environnements et variables du dépôt.
Pour créer les environnements manquants et leurs règles, utiliser
`python3 k8s/cd/environments.py --create LOGIN_GITHUB` avec le login du responsable
prod et les droits GitHub correspondants. Le script refuse de modifier les
protections si le CD est déjà activé. Les protections existantes incompatibles
doivent être revues dans GitHub. Un statut non nul indique une étape restante,
notamment si les variables du cluster sont absentes. Le script ne déploie rien.

Pour le mode privé AWS avec transfert de ports, voir
[la racine Terraform dédiée](../../infra/k3s/README.md).

### Certificats des Ingress privés

Pour les domaines de laboratoire, définir INGRESS_CA_B64 séparément dans
chaque environnement GitHub. Utiliser uniquement le certificat public TLS
du namespace concerné. Il est distinct de KUBE_CA_B64, qui authentifie
l'API Kubernetes. Exemple pour recette sur le nœud K3s :

```bash
sudo /usr/local/bin/kubectl -n recette get secret coldguard-tls -o 'jsonpath={.data.tls\.crt}'; echo
```

Renouveler cette variable à chaque remplacement du certificat autosigné.
La validité des certificats de laboratoire est de sept jours. Pour un domaine
avec certificat publiquement reconnu, laisser INGRESS_CA_B64 vide.
