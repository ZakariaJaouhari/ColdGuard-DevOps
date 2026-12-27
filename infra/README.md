# Infrastructure AWS de test

Cette infrastructure prépare un hôte Docker dans la région Stockholm (`eu-north-1`). Elle ne déploie pas les images applicatives ni les bases de recette ou de production.

| Élément | Choix |
|---|---|
| Réseau | VPC `10.42.0.0/16`, sous-réseau `10.42.1.0/24`, zone `eu-north-1a`, passerelle Internet |
| Instance | Une EC2 Amazon Linux 2023 x86_64, `c7i-flex.large`, IMDSv2 obligatoire |
| Accès | IPv4 publique pour les sorties, aucune entrée dans le groupe de sécurité, TCP 443 sortant, administration par Session Manager |
| Disques | Racine gp3 chiffrée de 24 Gio et volume gp3 chiffré de 20 Gio monté sur `/var/lib/docker` |
| État de test | Bucket S3 privé, chiffré et versionné, clé `coldguard/test/terraform.tfstate`, verrou natif S3 |
| Ressources durables | Bucket et rôle d’instance gérés séparément dans `bootstrap` |

**Coûts et données.** AWS facture notamment EC2, IPv4, EBS et S3. Le volume Docker subsiste à un redémarrage de la VM, mais est détruit avec la pile de test. Ne pas y conserver de données importantes. Une destruction du test laisse le bucket et ses versions en place. Une opération interrompue peut laisser des ressources facturées.

## 1. Initialisation dans un compte AWS de test dédié

Préparer Terraform 1.10 ou plus récent (1.x), AWS CLI v2, Python 3 et une session AWS temporaire. Les commandes suivantes partent de la racine Git. Vérifier l’identité et remplacer l’identifiant d’exemple par celui du compte attendu.

```bash
export AWS_TEST_ACCOUNT_ID=123456789012
export AWS_REGION=eu-north-1
aws sts get-caller-identity
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap plan -var="account_id=$AWS_TEST_ACCOUNT_ID" -out=bootstrap.tfplan
```

Examiner le plan avant d’exécuter cette étape une seule fois avec les droits d’administration S3 et IAM nécessaires au bootstrap.

```bash
terraform -chdir=infra/bootstrap apply bootstrap.tfplan
```

Le bootstrap utilise initialement un état **local**. Conserver une sauvegarde chiffrée de `infra/bootstrap/terraform.tfstate` hors Git. Le script de test initialise ensuite automatiquement le backend distant. Vérifier et versionner les fichiers `.terraform.lock.hcl` générés par les deux commandes `init`. Ces fichiers fixent les versions des providers. Le verrou d’écriture de l’état est l’objet S3 `.tflock`.

## 2. Cycle de test en ligne de commande

```bash
infra/scripts/test-env.sh plan
infra/scripts/test-env.sh apply
```

Le script valide le compte STS et le propriétaire du bucket, initialise le backend, attend le verrou, vérifie le plan JSON et applique le plan sauvegardé à cette exécution. L’opération `apply` recalcule le plan et refuse les remplacements destructifs. Elle attend les contrôles EC2 puis utilise SSM pour vérifier cloud-init, le montage du disque et Docker. Pour une session interactive, installer le plugin Session Manager et utiliser le rôle d’un opérateur autorisé.

```bash
aws ssm start-session --region eu-north-1 --target "$(terraform -chdir=infra/test output -raw instance_id)"
```

Pour **effacer les données du test et recréer la pile**, lancer uniquement la commande suivante. Une nouvelle AMI Amazon Linux peut être utilisée. La recréation n’est pas atomique.

```bash
infra/scripts/test-env.sh recreate coldguard-test
```

Pour **supprimer définitivement les ressources du test** et arrêter les frais EC2, EBS et IPv4 correspondants, utiliser séparément cette commande.

```bash
infra/scripts/test-env.sh destroy coldguard-test
```

## 3. Automatisation GitHub Actions

Sur push ou PR modifiant l’infrastructure, le workflow `Infrastructure ColdGuard` valide le code et exécute les tests Terraform avec un provider simulé, sans identifiants cloud. Pour utiliser AWS depuis Actions, intégrer le workflow à la branche par défaut `main`, puis préparer les éléments suivants.

1. Créer un environnement GitHub `coldguard-test`, limité à `main`, et configurer l’approbation des déploiements.
2. Dans le compte de test, créer ou réutiliser le fournisseur OIDC `https://token.actions.githubusercontent.com` et un rôle distinct du rôle de la VM. Limiter la confiance à `sts:AssumeRoleWithWebIdentity` avec `aud = sts.amazonaws.com` et `sub = repo:ZakariaJaouhari@133804406/ColdGuard-DevOps@1511708458:environment:coldguard-test`.
3. Renseigner les variables d’environnement GitHub `AWS_TEST_ACCOUNT_ID` et `AWS_TEST_ROLE_ARN`. Aucune clé AWS longue durée n’est nécessaire.
4. Dans Actions, sélectionner le workflow, puis **Run workflow** sur `main`. Commencer par `plan`. Pour `apply`, `destroy` ou `recreate`, saisir `coldguard-test` en confirmation. Les exécutions sont sérialisées.

Le rôle de déploiement doit disposer de la lecture du bucket et de la liste des clés nécessaires, de GetObject et PutObject sur l’état de test, ainsi que GetObject, PutObject et DeleteObject sur sa clé de verrou. Limiter EC2 à la région, aux ressources de test et au cycle réseau, instance et EBS décrit ci-dessus. Autoriser la lecture du profil d’instance et `iam:PassRole` uniquement sur `coldguard-test-ssm` pour EC2. Autoriser SSM GetParameter sur l’AMI publique, DescribeInstanceInformation, ListCommandInvocations et SendCommand limité à AWS-RunShellScript sur les instances ColdGuard de test. Le rôle de déploiement ne doit pouvoir ni administrer le bucket ni modifier les rôles IAM.

## 4. Vérifications sans compte AWS

```bash
python3 -m unittest discover -s infra/scripts
terraform -chdir=infra/bootstrap init -backend=false
terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/test init -backend=false
terraform -chdir=infra/test validate
terraform -chdir=infra/test test
```

Ces commandes s’exécutent dans un clone propre et nécessitent l’accès au registre Terraform pour installer le provider. Les tests Python utilisent des doubles de commandes. Les tests Terraform utilisent `mock_provider` et ne garantissent ni la disponibilité en zone, ni les autorisations IAM, ni le démarrage d’une VM réelle.

### Préparer une recréation du test

Depuis la racine du dépôt, avec AWS_TEST_ACCOUNT_ID déjà défini, lancer
`bash infra/scripts/test-env.sh plan-destroy`. Cette commande vérifie le plan
sans appliquer de changement. Vérifier les dix ressources et les identifiants.
Le bootstrap reste séparé.

La recréation Terraform seule supprime les données et ne redéploie pas ColdGuard.
Sur la VM source, suspendre les écritures et lancer
`sudo bash stack-transfer.sh backup /root/coldguard.tgz` avec le script copié
depuis infra/scripts. Il suppose la présence de /opt/coldguard/compose.yaml,
.env et docker/mosquitto.conf. Il exporte MySQL et ces trois fichiers.
Les autres volumes et fichiers ne sont pas inclus.

Cette archive contient des secrets en clair et des données. La conserver hors Git,
dans un stockage privé chiffré indépendant de la VM, vérifier son SHA-256
après transfert et tester la restauration sur une VM vierge isolée avant
toute suppression. Sur la cible avec Docker Compose et le volume Docker monté,
utiliser uniquement une archive de confiance vérifiée et lancer
`sudo bash stack-transfer.sh restore /root/coldguard.tgz`.
Le script refuse une cible avec des volumes ou conteneurs existants.
Contrôler les données métier après import et rouvrir le tunnel avec le nouvel ID.
Le transfert externe et la restauration sont manuels.

### Configurer la VM avec Ansible

Le déploiement conserve Docker Compose sur une VM Amazon Linux 2023 x86_64.
K3s ne fait pas partie de cette architecture. Terraform prépare le disque et
cloud-init initialise Docker. Après apply ou recreate, le script vérifie les
tags et le volume de la VM issue de l’état S3. SSM exécute ensuite localement
l’inventaire ansible/inventory.yml sur cette seule VM, avec les droits root.
Ne pas exécuter site.yml directement dans CloudShell ou sur le poste de travail.

Le rôle appelant doit aussi autoriser ec2:DescribeInstances et
ssm:GetCommandInvocation. La VM doit pouvoir joindre les dépôts Amazon Linux
et GitHub en HTTPS. Aucun accès SSH ni bucket de transfert supplémentaire.
Les rôles démarrent SSM et Docker, vérifient Compose, arrêtent et désactivent
sshd après contrôle de SSM et corrigent les modes des fichiers présents.
Le script installe ansible-core depuis les dépôts de la distribution puis
exécute deux passes. Toute erreur ou modification à la seconde passe fait
échouer le job. La restauration des données reste une opération distincte.

Pour la VM existante après fusion ou mise à jour de la branche, depuis la
racine du dépôt dans CloudShell avec AWS_TEST_ACCOUNT_ID déjà défini, utiliser

```bash
export TF_DATA_DIR="$(mktemp -d /tmp/terraform-test.XXXXXX)"
bash infra/scripts/test-env.sh configure
```

Cette opération utilise terraform init, validate et output sans plan ni apply.
En cas d’échec Ansible après une création, corriger la cause puis reprendre
avec configure. Ne pas relancer recreate pour réparer une configuration.
Les plans et la destruction seule ne lancent aucun playbook. Le workflow
manuel sur main demande la confirmation coldguard-test pour configure.
La CI sans compte AWS vérifie la syntaxe et rejoue uniquement les tâches de
permissions dans un conteneur jetable. La vérification complète exige la VM.
