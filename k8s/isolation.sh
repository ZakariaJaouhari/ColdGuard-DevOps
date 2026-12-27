#!/usr/bin/env bash
set -euo pipefail
: "${COLDGUARD_CONTEXT:?Contexte requis}"
k() { kubectl --context "$COLDGUARD_CONTEXT" "$@"; }
stages=(dev recette prod)
# Probe real pod IPs so that DNS failure cannot pass as network isolation.
for dst in "${stages[@]}"; do
  for app in mysql mqtt backend frontend; do
    k -n "$dst" wait --for=condition=Ready pod -l app="$app" --timeout=90s
  done
  k -n "$dst" wait hpa/frontend --for=condition=ScalingActive --timeout=120s
  k -n "$dst" top pods
  answer=$(k -n "$dst" auth can-i get secrets --as="system:serviceaccount:$dst:observer" || true)
  [[ $answer == no ]] || exit 1
  k -n "$dst" auth can-i get pods --as="system:serviceaccount:$dst:observer"
done
for src in "${stages[@]}"; do
  for dst in "${stages[@]}"; do
    if [[ $src != "$dst" ]]; then
      answer=$(k -n "$dst" auth can-i get pods --as="system:serviceaccount:$src:observer" || true)
      [[ $answer == no ]] || exit 1
    fi
    for app in mysql mqtt frontend backend; do
      case "$app" in
        mysql) port=3306 ;;
        mqtt) port=1883 ;;
        *) if [[ $src == "$dst" ]]; then continue; fi; port=8080 ;;
      esac
      ip=$(k -n "$dst" get pod -l app="$app" -o jsonpath='{.items[0].status.podIP}')
      [[ -n "$ip" ]]
      # curl returns the connected peer even if the non-HTTP protocol times out.
      result=$(k -n "$src" exec deployment/backend -c backend -- sh -ec '
        command -v curl >/dev/null
        if curl --noproxy "*" -so /dev/null --connect-timeout 2 --max-time 3 -w "%{remote_ip}" "http://$1:$2/"; then exit 0; fi
      ' probe "$ip" "$port")
      if [[ $src == "$dst" ]]; then
        [[ "$result" == "$ip" ]] || { echo "Connexion locale impossible $src/$app"; exit 1; }
      else
        [[ -z "$result" ]] || { echo "Isolation rompue $src -> $dst/$app"; exit 1; }
      fi
      echo "OK $src -> $dst/$app"
    done
  done
done
