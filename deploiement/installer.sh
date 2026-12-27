#!/usr/bin/env bash
# Installe ou met à jour l'assistant IA et n8n sur une machine Ubuntu.
# Lancer avec : sudo bash installer.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then
  echo "Lancez cette commande : sudo bash installer.sh"
  exit 1
fi

echo "1/4  Installation de Docker"
if ! docker compose version >/dev/null 2>&1; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2 docker-buildx
fi

echo "2/4  Mémoire de secours"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

echo "3/4  Clés"
if [ ! -s .env ]; then
  echo "Collez chaque clé puis appuyez sur Entrée. Rien ne s'affiche : c'est normal."
  read -rsp "Clé OpenAI : " openai; echo
  read -rsp "Clé Simli (Entrée pour passer) : " simli; echo
  openai="$(printf '%s' "$openai" | tr -d '[:space:]')"
  simli="$(printf '%s' "$simli" | tr -d '[:space:]')"
  if [ -z "$openai" ]; then
    echo "La clé OpenAI est obligatoire. Relancez la commande."
    exit 1
  fi
  (umask 077; printf 'OPENAI_API_KEY=%s\nSIMLI_API_KEY=%s\n' "$openai" "$simli" > .env)
else
  echo "Clés déjà enregistrées. Pour les changer : sudo rm .env, puis relancez."
fi

echo "4/4  Démarrage"
docker compose up -d --build --remove-orphans
docker compose ps
echo
echo "Terminé. Ouvrez tout de suite https://flux.accessimai.com pour créer votre compte."
