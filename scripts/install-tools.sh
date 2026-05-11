#!/usr/bin/env bash
set -euo pipefail

command -v kubectl >/dev/null || brew install kubernetes-cli
command -v helm >/dev/null || brew install helm
command -v eksctl >/dev/null || brew install weaveworks/tap/eksctl
command -v aws >/dev/null || brew install awscli
command -v docker >/dev/null || brew install --cask docker

echo "Installed/verified kubectl, helm, eksctl, aws, docker"
