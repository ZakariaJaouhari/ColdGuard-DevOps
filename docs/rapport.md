% ColdGuard | Rapport final de validation
% Zakaria Jaouhari
% 27 décembre 2026

# Résultat de la livraison

ColdGuard centralise la télémétrie des réfrigérateurs hospitaliers. Le projet vise à livrer la même version en recette puis en production avec approbation humaine, et à mesurer le service après livraison. Le laboratoire AWS héberge trois environnements sur une seule machine. Une panne de ce nœud les affecterait simultanément.

Le parcours de livraison a fonctionné pour la révision 5902551. Le contrôle de sécurité a détecté une faille sur 33194b3. Le HPA a réussi sur Docker. Sur 3b925b7, les deux images passent le contrôle des vulnérabilités critiques. Cette révision reste à déployer. Le feu vert pour une exploitation hautement disponible reste hors du périmètre démontré.

![Flux de livraison, application et supervision](architecture.png)

# Traçabilité de la livraison

Le [workflow de vérification](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52138380811) a réussi les jobs backend, frontend, Docker, publication et recette. Docker exporte les images testées. Le job de publication les étiquette par SHA dans GHCR. La recette exige la variable COLDGUARD_CD_ENABLED active. Le rôle OIDC et le tunnel SSM donnent au runner un accès temporaire au cluster. Les droits Kubernetes séparent recette et production.

La capture de l’approbation montre la mise en attente de prod. Le [job de production](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52140986211) a ensuite réussi. Le [retour arrière en recette](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52139439910) a pris 34,2 secondes selon le journal de démonstration, sous l’objectif de cinq minutes. Ces opérations correspondent à des exécutions distinctes.

# Vérification du service

Les trois namespaces ont réussi chacun huit contrôles après activation de la production. Ils couvrent Spring, JVM, la sonde HTTP frontend, le kubelet, les séries CPU et mémoire et la présence de journaux frontend et backend. Le dernier relevé du nœud indique 246 mCPU et 4 796 Mio, soit 12 % et 61 %. Les réservations CPU prévues en recette atteignaient 90,8 %. La marge de planification doit être contrôlée séparément de la consommation instantanée.

## Performance en dev

Le client a envoyé 150 lectures authentifiées successives de /api/fridges à environ une requête par seconde via le service interne. Les 150 réponses étaient HTTP 200. La fenêtre Prometheus couvre 15 minutes et inclut toutes les routes API du namespace.

| Mesure | Seuil | Résultat |
|---|---:|---:|
| P95 côté serveur | ≤ 500 ms | 18,45 ms |
| Taux HTTP 5xx | < 1 % | 0 % |
| Requêtes estimées | ≥ 100 | 159,68 |
| Sonde frontend | ≥ 99 % | 30/30 |
| Collecte Spring | ≥ 99 % | 30/30 |

Prometheus extrapole la variation du compteur sur la fenêtre. Le client compte les réponses directement. Cette mesure à faible charge ne permet pas de conclure sur la concurrence, la latence externe ou les performances de production.

## Alertes

Le [workflow observabilité](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52145586295) valide la configuration et les scénarios de règles. Trois alertes injectées directement dans Alertmanager ont produit trois messages firing à 18 h 29 puis trois resolved vers 18 h 31. Les scénarios couvraient la collecte Spring, les erreurs 5xx et la latence. Une détection complète depuis une panne réelle reste à démontrer.

# Essais de résistance et limites

- Échec de test. Les dépendances du workflow imposent backend, frontend et Docker avant publication. Le test local vérifie cette structure. Une exécution négative sur GitHub reste nécessaire.
- Faille critique. Le nouveau contrôle analyse les deux archives Docker via [Trivy 0.77.0](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0). Un rapport synthétique critique entraîne une erreur. Sur 33194b3, le [scan du backend](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52163558693/job/161301882953) a bloqué le job Docker sur CVE-2025-24813. La branche feature exclut déjà la publication. Sur 32646f2, le scan ne signale plus cette référence mais bloque sur CVE-2026-59414, CVE-2026-47884 et CVE-2026-59313 dans Spring. Après migration vers Spring Boot 4.1.3 et Tomcat 11.0.30, le [contrôle frontend](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52166664507/job/161311865787) a encore signalé quatre alertes Nginx. Sur 3b925b7, le [job Docker](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52167178894/job/161313562996) confirme Nginx 1.30.9-r0, une configuration valide et les deux scans réussis. Les jobs publish et recette ont été ignorés conformément aux conditions de branche.
- Infrastructure. La validation Terraform sur fournisseur simulé a réussi. Le job aws-test était ignoré sur cette exécution. La création initiale des 14 ressources K3s ne démontre pas la recréation de la VM Compose.
- Scalabilité. Le HPA du frontend cible 70 % de CPU, de une à quatre répliques. Le scénario ajouté attend deux répliques prêtes puis le retour à une sur le runner Docker. Le [job Docker](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52163558668/job/161302084323) a validé ce scénario sur 33194b3. La charge CPU synthétique a atteint 580 % de la demande CPU, puis le déploiement est revenu à 1/1 à 20 h 11 UTC.
- Compatibilité. Le laboratoire Docker a réussi. Le [laboratoire containerd](https://github.com/ZakariaJaouhari/ColdGuard-DevOps/actions/runs/52138380766) a échoué. Ne pas étendre la conclusion à ce moteur.

# Décision et suite

Conserver le laboratoire pour la démonstration. Avant une exploitation réelle, retirer les comptes de démonstration, remplacer les certificats temporaires, tester les restaurations hors nœud et prévoir une capacité redondante. Rejouer les scénarios du guide sur une révision identifiée et annexer leurs liens au registre de preuves.
