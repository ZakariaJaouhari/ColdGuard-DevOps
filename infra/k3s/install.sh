#!/bin/bash
set -euo pipefail
umask 022
systemctl enable --now amazon-ssm-agent
systemctl is-active --quiet amazon-ssm-agent
systemctl disable --now sshd
dnf install -y docker socat iptables iproute conntrack-tools
systemctl enable --now docker
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
release=https://github.com/k3s-io/k3s/releases/download/v1.34.6%2Bk3s1
curl --retry 3 -fsSL "$release/k3s" -o k3s
curl --retry 3 -fsSL "$release/sha256sum-amd64.txt" -o sums
awk '$2=="k3s" || $2=="*k3s"' sums | sha256sum -c -
install -m755 k3s /usr/local/bin/k3s
ln -sf /usr/local/bin/k3s /usr/local/bin/kubectl
install -d -m700 /etc/rancher/k3s
cat >/etc/rancher/k3s/config.yaml <<'CONFIG'
docker: true
secrets-encryption: true
write-kubeconfig-mode: "0600"
tls-san:
  - 127.0.0.1
kube-apiserver-arg:
  - oidc-issuer-url=https://token.actions.githubusercontent.com
  - oidc-client-id=coldguard-k3s
  - oidc-username-claim=sub
  - "oidc-username-prefix=github:"
  - oidc-required-claim=repository=ZakariaJaouhari/ColdGuard-DevOps
CONFIG
cat >/etc/systemd/system/k3s.service <<'UNIT'
[Unit]
After=network-online.target docker.service
Wants=network-online.target
Requires=docker.service
[Service]
Type=notify
ExecStart=/usr/local/bin/k3s server
Restart=always
RestartSec=10
Delegate=yes
KillMode=process
LimitNOFILE=1048576
TasksMax=infinity
TimeoutStartSec=300
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now k3s
kubectl wait node --all --for=condition=Ready --timeout=180s
