#!/usr/bin/env bash
# Ubuntu host Nginx; use only the OfficeTemp vhost.
set -euo pipefail
cd "$(dirname "$0")"
domain=office.estateinsight.ru
site=/etc/nginx/conf.d/officetemp.conf
webroot=/var/www/officetemp-acme
command -v certbot >/dev/null
nginx -t
if [[ -e "$site" ]]; then
  grep -Fxq '# Managed by OfficeTemp' "$site" || { echo "$site belongs to another service"; exit 1; }
elif nginx -T 2>/dev/null | awk '/^[[:space:]]*server_name / && /office\.estateinsight\.ru[ ;]/ {found=1} END {exit !found}'; then
  echo "An existing Nginx vhost already owns $domain. Check its configuration." >&2
  exit 1
fi
install -d -m 755 "$webroot"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
apply_config() {
  if cmp -s "$1" "$site"; then return; fi
  if [[ -f "$site" ]]; then cp "$site" "$tmp/previous"; else rm -f "$tmp/previous"; fi
  install -m 644 "$1" "$site"
  if nginx -t && systemctl reload nginx; then return; fi
  if [[ -f "$tmp/previous" ]]; then install -m 644 "$tmp/previous" "$site"; else rm -f "$site"; fi
  return 1
}
if [[ ! -f /etc/letsencrypt/live/$domain/fullchain.pem ]]; then
  apply_config nginx-http.conf
  certbot certonly --webroot -w "$webroot" -d "$domain" --cert-name "$domain" \
    --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook 'systemctl reload nginx'
fi
cat nginx-http.conf nginx-https.conf > "$tmp/site"
apply_config "$tmp/site"
