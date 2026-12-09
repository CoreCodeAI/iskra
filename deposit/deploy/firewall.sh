#!/bin/bash
# Container-Optimized OS drops every inbound connection but SSH. Admit iskra-1
# (10.240.15.2), and only it, to the webhook port (8080, Caddy forwards
# Alchemy's deliveries) and the app API (8081, New API); the GCP firewall rule
# iskra-deposit-from-app admits the same. deploy.sh runs this and installs it
# as the machine's startup-script, so it is applied again on every boot.
set -eu
for port in 8080 8081; do
  iptables -C INPUT -p tcp -s 10.240.15.2/32 --dport "$port" -j ACCEPT 2>/dev/null ||
    iptables -A INPUT -p tcp -s 10.240.15.2/32 --dport "$port" -j ACCEPT
done
