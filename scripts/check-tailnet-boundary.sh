#!/usr/bin/env bash
set -euo pipefail

host="${1:-doh.lumilumi.xyz}"
ssh_host="${SSH_HOST:-dumachine}"

# A successful private HTTPS check alone cannot detect a second listener.
ssh "$ssh_host" 'kubectl -n kube-system get service traefik -o json' |
  bun --eval '
    const { spec } = await Bun.stdin.json();
    if (spec.type !== "LoadBalancer" ||
        spec.allocateLoadBalancerNodePorts !== false ||
        spec.ports.some((port) => port.nodePort != null) ||
        JSON.stringify(spec.loadBalancerSourceRanges) !== JSON.stringify(["100.64.0.0/10"])) {
      console.error("FAIL: Traefik must enforce the tailnet source range with no NodePorts.");
      process.exit(1);
    }
  '

tail_ip="$(ssh "$ssh_host" 'tailscale ip -4')"
lan_ip="$(ssh "$ssh_host" "ip -br -4 address show dev ens18 | tr -s ' ' | cut -d' ' -f3 | cut -d/ -f1")"
if [[ -z "$tail_ip" || -z "$lan_ip" || "$tail_ip" == "$lan_ip" ]]; then
  printf 'FAIL: need distinct tailnet and LAN addresses.\n' >&2
  exit 1
fi

curl --noproxy '*' --fail --silent --show-error --connect-timeout 3 --max-time 5 \
  --resolve "$host:443:$tail_ip" "https://$host/" >/dev/null

# Test the former NodePorts too. A 401, a 404, or even a TLS error means
# a LAN client reached a listener. Accept only refusal or a pre-connect timeout.
for port in 80 443 30178 30636; do
  case "$port" in
    80|30178) protocol=http; service_port=80 ;;
    *) protocol=https; service_port=443 ;;
  esac
  rc=0
  connected="$(curl --noproxy '*' --silent --connect-timeout 3 --max-time 5 \
    --connect-to "$host:$service_port:$lan_ip:$port" --output /dev/null \
    --write-out '%{time_connect}' "$protocol://$host/")" || rc=$?
  if [[ ! "$rc" =~ ^(7|28)$ || ! "$connected" =~ ^0([.]0+)?$ ]]; then
    printf 'FAIL: cannot confirm LAN block on %s:%s (curl %s, connect %s).\n' \
      "$lan_ip" "$port" "$rc" "$connected" >&2
    exit 1
  fi
done

printf 'PASS: %s works at %s, LAN ports 80, 443, 30178 and 30636 blocked at %s.\n' \
  "$host" "$tail_ip" "$lan_ip"
