#!/bin/bash
# Fresh dedicated Debian 13 host only. Point the supplied DNS name at it first.
# Run as root from scripts/private-attachment-scanner. No secrets in arguments.
set -euo pipefail
[ "$(id -u)" = 0 ]
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 ]]
host=${1:-}
[[ $host =~ ^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$ ]]
test -f clamd-gateway.mjs && test -f start-private-gateway.mjs || exit 1
for path in /etc/caddy /etc/clamav /etc/sce-scanner /opt/sce-scanner; do
  if test -e "$path"; then echo "Requires a clean host: $path exists" >&2; exit 1; fi
done
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y clamav-daemon clamav-freshclam nodejs openssl ca-certificates
install -d -m 0755 /opt/sce-scanner /etc/systemd/system/clamav-daemon.service.d
install -m 0644 clamd-gateway.mjs start-private-gateway.mjs /opt/sce-scanner/
install -d -m 0700 /etc/sce-scanner
(umask 077; printf 'SCE_RECORD_SCANNER_TOKEN=' > /etc/sce-scanner/gateway.env
 openssl rand -hex 32 >> /etc/sce-scanner/gateway.env)
conf=/etc/clamav/clamd.conf
sed -i -E '/^(TCPSocket|TCPAddr|AlertEncrypted|AlertExceedsMax|MaxThreads|StreamMaxLength|LocalSocketMode|LogClean|LogVerbose|LeaveTemporaryFiles)\s/d' "$conf"
cat >> "$conf" <<'EOF'

AlertEncrypted yes
AlertExceedsMax yes
MaxThreads 2
StreamMaxLength 10M
LocalSocketMode 660
LogClean no
LogVerbose no
LeaveTemporaryFiles no
EOF
grep -Eq '^LocalSocket /(var/)?run/clamav/clamd.ctl$' "$conf"
cat >/etc/systemd/system/clamav-daemon.service.d/utc.conf <<'EOF'
[Service]
Environment=TZ=UTC
PrivateTmp=true
EOF
cat >/etc/systemd/system/sce-scanner.service <<'EOF'
[Unit]
After=clamav-daemon.service
Wants=clamav-daemon.service
[Service]
DynamicUser=yes
SupplementaryGroups=clamav
EnvironmentFile=/etc/sce-scanner/gateway.env
Environment=SCE_CLAMD_SOCKET=/run/clamav/clamd.ctl
ExecStart=/usr/bin/node /opt/sce-scanner/start-private-gateway.mjs
Restart=on-failure
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
RestrictAddressFamilies=AF_UNIX AF_INET
LimitCORE=0
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl stop clamav-freshclam
trap "systemctl start clamav-freshclam" EXIT
freshclam --stdout
trap - EXIT
systemctl enable --now clamav-freshclam clamav-daemon sce-scanner
systemctl restart clamav-daemon
systemctl restart sce-scanner
cd /opt/sce-scanner
node --input-type=module <<'EOF'
import {verifyClamdReadiness,scanLocalClamd} from './clamd-gateway.mjs';
import {setTimeout as wait} from 'node:timers/promises';
const sock='/run/clamav/clamd.ctl';
for(let i=0;i<90 && !await verifyClamdReadiness(sock);i++)await wait(2000);
if(!await verifyClamdReadiness(sock) || await scanLocalClamd(Buffer.from("SCE clean check"),sock)!=="CLEAN")throw Error("Scanner not ready");
EOF
apt-get install -y caddy
cat >/etc/caddy/Caddyfile <<EOF
$host {
  @scan {
    method POST
    path /v1/scan
    header Authorization "Bearer *"
  }
  handle @scan {
    request_body {
      max_size 10485760
    }
    reverse_proxy 127.0.0.1:9084
  }
  respond 404
}
EOF
caddy validate --config /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
systemctl is-active --quiet sce-scanner
echo 'Verify authenticated TLS, negative tests and updates before enabling delivery.'
