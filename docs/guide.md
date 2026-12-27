% ColdGuard | Installation et recette technique

# Préparer le dépôt

Utiliser Linux x86-64 pour le laboratoire avec Docker, Git, Python 3.9+, PyYAML, kubectl, curl, OpenSSL 3 et socat. Depuis une copie de la révision livrée, exécuter à la racine du dépôt les commandes suivantes.

```bash
git rev-parse HEAD
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install PyYAML==6.0.2
python3 k8s/verify.py
bash observability/validate.sh
for d in scripts infra/scripts k8s/cd observability; do
  python3 -B -m unittest discover -s "$d" || exit 1
done
```

Sur une machine jetable autorisant Docker privilégié, lancer `bash k8s/lab.sh`. Réserver les ports 16443 et 18443. Le script crée puis supprime son propre cluster. Vérifier les trois namespaces, la persistance, les refus inter-environnements et la démonstration de rollback. Le scénario HPA natif est réservé au runner GitHub Docker.

# Installer sur un nouveau laboratoire AWS

1. Préparer un compte de test, AWS CLI, Session Manager, Terraform 1.12.2, le stockage S3 de l’état et le fournisseur OIDC GitHub. Suivre infra/README.md puis infra/k3s/README.md pour les variables de compte, l’AMI et le rôle. Les ressources AWS sont facturables.
2. Exporter AWS_TEST_ACCOUNT_ID avec l’identifiant du compte de test vérifié. Lancer `bash infra/k3s/plan.sh`. Vérifier que le plan vise uniquement le nouveau laboratoire et ne remplace aucune instance. Après validation du coût et du plan, utiliser `terraform -chdir=infra/k3s apply k3s.tfplan`. Ne pas répéter sur le nœud existant.
3. Récupérer instance_id avec `terraform -chdir=infra/k3s output -raw instance_id`. Ouvrir `aws ssm start-session --region eu-north-1 --target ID_INSTANCE`. Contrôler cloud-init, K3s et le stockage. Transférer la révision revue sur le nœud et ouvrir la racine du dépôt.
4. Pour un laboratoire neuf uniquement, exécuter le bloc ci-dessous. Les certificats de démonstration expirent après sept jours. Pour de vrais domaines, fournir TLS_CERT et TLS_KEY conformément à k8s/README.md.

```bash
sudo /usr/local/bin/kubectl get nodes,storageclass
for ns in dev recette prod; do
  sudo env PATH="/usr/local/bin:$PATH" COLDGUARD_CONTEXT=default \
    bash k8s/deploy.sh "$ns" --lab || exit 1
done
sudo env PATH="/usr/local/bin:$PATH" COLDGUARD_CONTEXT=default bash k8s/isolation.sh
```

5. Suivre k8s/cd/README.md pour les rôles, les certificats publics et les variables GitHub. Appliquer rbac.yaml dans recette et prod et les RoleBindings correspondants. Vérifier le sujet OIDC, exiger une approbation sur prod et contrôler le refus de recette vers prod avant activation de la CD.
6. Depuis observability, lancer séparément `sudo bash install.sh dev --slack`, puis recette et prod sans --slack pendant une fenêtre autorisée. Le backend redémarre. Saisir le webhook au prompt masqué. Attendre la collecte puis lancer `sudo python3 -B check.py dev` et répéter pour recette et prod. Suivre observability/README.md pour le tunnel Grafana. Ne jamais publier les secrets ni le kubeconfig.

# Scénarios à exécuter et preuves attendues

- Pipeline positif. Sur un dépôt de test isolé, suivre un SHA depuis les tests jusqu’à GHCR puis vérifier la recette, l’approbation et les images réellement déployées. Archiver les URL et le résultat des smoke tests.
- Blocage. Dans une copie jetable sans accès AWS ni publication réelle, utiliser une branche develop et remplacer les actions de publication et déploiement par des témoins inoffensifs en conservant leurs conditions et dépendances. Vérifier une exécution témoin positive. Faire ensuite échouer un test frontend. Exiger frontend rouge et les deux témoins ignorés. Une simple branche feature rendrait la preuve ambiguë.
- Critique. Restaurer le test. Dans cette même copie, injecter un rapport Trivy de test contenant TEST-001 CRITICAL avant gate.py. Attendre un échec Docker citant TEST-001 et les témoins ignorés. Retirer la simulation et vérifier le scan réel des deux images. Ne jamais publier une image vulnérable pour cette démonstration.
- Recréation. Sur la seule VM jetable coldguard-test, sauvegarder les données, vérifier le compte, le backend et le plan de destruction. L’opération recreate du workflow Infrastructure sur main détruit puis recrée cette cible. Exiger une autorisation explicite avant lancement. Comparer les identifiants EC2 avant et après, vérifier SSM Online, le volume, Ansible et l’idempotence. Conserver les logs. Ne jamais viser infra/k3s.
- HPA. Sur la nouvelle révision, déclencher Kubernetes ColdGuard sur runner hébergé. Conserver les lignes HPA avant, pendant et après les 120 secondes de CPU synthétique. Vérifier une montée à au moins deux pods prêts et la stabilisation à un. Cette expérience isole la réaction CPU.
- Performance. Sur dev, reproduire le protocole du rapport, attendre deux collectes et exécuter `sudo python3 -B check.py dev --slo` depuis observability. Conserver les statuts HTTP côté client et la fenêtre Grafana avec le filtre dev. Les réponses 401 ne valident pas une lecture authentifiée.
