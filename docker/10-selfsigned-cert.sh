#!/bin/sh
# Generates a self-signed TLS certificate on first start if none exists.
# Set CERT_HOSTS (comma separated) to the names/IPs you will use from other devices,
# e.g. CERT_HOSTS="192.168.1.20,darts.local". The private key never leaves the volume.
set -e
CERT_DIR=/etc/nginx/certs
mkdir -p "$CERT_DIR"

if [ ! -s "$CERT_DIR/oche.crt" ] || [ ! -s "$CERT_DIR/oche.key" ]; then
  SAN="DNS:localhost,IP:127.0.0.1"
  OLD_IFS="$IFS"; IFS=','
  for h in ${CERT_HOSTS:-}; do
    h=$(echo "$h" | tr -d ' ')
    [ -z "$h" ] && continue
    if echo "$h" | grep -Eq '^[0-9.]+$'; then SAN="$SAN,IP:$h"; else SAN="$SAN,DNS:$h"; fi
  done
  IFS="$OLD_IFS"
  echo "[oche] generating self-signed certificate for: $SAN"
  openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
    -keyout "$CERT_DIR/oche.key" -out "$CERT_DIR/oche.crt" \
    -subj "/CN=Oche Darts (local)" -addext "subjectAltName=$SAN" >/dev/null 2>&1
  chmod 600 "$CERT_DIR/oche.key"
fi
