import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

// Exercise the live check without requiring SSH access or a tailnet in CI.
function check(service = {}, reachable = "", exitCode = 0) {
  return spawnSync(
    "bash",
    [
      "-c",
      `
      ssh() {
        case "$2" in
          kubectl*) echo "$SERVICE" ;;
          tailscale*) echo 100.64.0.1 ;;
          ip*) echo 192.168.1.2 ;;
          *) return 1 ;;
        esac
      }
      curl() {
        case "$*" in
          *--resolve*) return 0 ;;
          *"192.168.1.2:$REACHABLE "*) echo "0.001"; return "$CURL_STATUS" ;;
          *) echo "0.000000"; return 28 ;;
        esac
      }
      source scripts/check-tailnet-boundary.sh
    `,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SERVICE: JSON.stringify({
          spec: {
            type: "LoadBalancer",
            allocateLoadBalancerNodePorts: false,
            loadBalancerSourceRanges: ["100.64.0.0/10"],
            ports: [{ port: 80 }, { port: 443 }],
            ...service,
          },
        }),
        REACHABLE: reachable,
        CURL_STATUS: String(exitCode),
      },
    },
  );
}

test("accepts a restricted load balancer with no LAN listeners", () => {
  expect(check().status).toBe(0);
});

test.each([
  { allocateLoadBalancerNodePorts: true },
  { ports: [{ port: 443, nodePort: 32001 }] },
  { loadBalancerSourceRanges: ["0.0.0.0/0"] },
])("rejects an unsafe live Traefik service %j", (service) => {
  expect(check(service).stderr).toContain("Traefik must enforce");
});

test.each(["80", "443", "30178", "30636"])("rejects a reachable LAN port %s", (port) => {
  expect(check({}, port).stderr).toContain("192.168.1.2:" + port);
});

test("rejects a connection that succeeds and then times out", () => {
  expect(check({}, "30636", 28).status).toBe(1);
});
