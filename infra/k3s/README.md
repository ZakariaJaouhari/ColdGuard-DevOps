# Cluster K3s dédié à ColdGuard

Ce répertoire est une racine Terraform indépendante du test Docker Compose.
Le backend S3 utilise coldguard/k3s/terraform.tfstate. La configuration ne
modifie ni la VM actuelle ni les volumes Compose. Le workflow Terraform valide
cette racine sans l'appliquer. Le laboratoire GitHub reste distinct.

## Avant tout provisionnement

- Vérifier le budget AWS. Le projet prévoit une EC2 m7i-flex.large, une IPv4
  publique pour les connexions sortantes et un disque racine gp3 chiffré de
  50 GiB. Lancer cette VM peut consommer des crédits ou générer des frais.
- Vérifier la présence du fournisseur IAM token.actions.githubusercontent.com
  avec audience sts.amazonaws.com. Il est partagé au niveau du compte. Le
  plan le consulte sans le créer. Vérifier le format des sujets GitHub OIDC
  du dépôt et adapter tunnel.tf et les RoleBindings si nécessaire.
- Dans CloudShell, depuis la racine du dépôt, ne lancer que la prévisualisation.

```bash
export AWS_TEST_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
bash infra/k3s/plan.sh
```

Examiner le plan avant toute décision. Fixer K3S_AMI_ID à l'AMI choisie pour
les plans suivants afin d'éviter une demande de remplacement. prevent_destroy
bloque les remplacements involontaires tant que le bloc reste présent.
Le stockage local est lié à la VM. Ce cluster à un seul nœud n'est pas
hautement disponible. Sauvegarder MySQL en dehors de la VM.

## Mise en service après création autorisée

Le bootstrap installe K3s avec Docker et active OIDC, IMDSv2 et le chiffrement
des Secrets. Contrôler cloud-init, kubectl get nodes et kubectl get pods -A
via SSM. Les groupes de sécurité ne permettent aucune entrée. Déployer les
namespaces depuis la VM avec k8s/deploy.sh en utilisant le contexte administrateur
local et des certificats reconnus par le runner. Adapter les hôtes .test avant
déploiement. Ne jamais envoyer le fichier k3s.yaml à GitHub.

Suivre k8s/cd/README.md pour les RoleBindings et la protection des environnements.
Le bootstrap définit déjà les paramètres OIDC de l'API. Dans chaque environnement
GitHub, configurer les variables suivantes en plus de COLDGUARD_URL.

| Variable | Valeur |
|---|---|
| K3S_INSTANCE_ID | sortie instance_id de cette racine |
| K3S_TUNNEL_ROLE | sortie tunnel_role |
| AWS_TEST_ACCOUNT_ID | compte AWS cible |
| KUBE_SERVER | https://127.0.0.1:16443 |
| KUBE_CA_B64 | sortie de sudo base64 -w0 /var/lib/rancher/k3s/server/tls/server-ca.crt |

Les tunnels SSM relient 16443 à 6443 et 18443 à 443. Le client HTTPS préserve
le nom du certificat. Le rôle AWS de transfert ne donne pas de shell. Le
jeton GitHub pour kubectl reçoit les droits du seul namespace cible.
Les tests sur le laboratoire ne vérifient pas ces autorisations AWS.
