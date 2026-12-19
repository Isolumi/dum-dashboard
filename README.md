# Dum Dashboard

A private, Tailscale-only personal dashboard for dumachine. Its Homelab section combines K3s,
Argo CD, GitHub Actions, GHCR, Prometheus, private service probes, and live pod logs in one read-only
interface.

## Dashboard refresh behavior

Todos, Buy list, Jobs, Calendar and Monies display the last successful result while refreshing.
The dashboard reuses snapshots up to 30 minutes old from this tab’s session storage. A first visit,
expired snapshot or unavailable storage falls back to the normal loading state. Empty results count
as successful reads. Calendar snapshots contain event IDs, titles and times and are cleared when
access expires. Monies separates the overview from the selected page and view.

The Stale button beside the clock shows which personal tools failed to refresh or have gone
30 seconds without a successful read. Open it to check their last refresh times. Polling pauses
in hidden tabs and resumes when visible. Homelab keeps its own freshness labels and shares
snapshots in memory during navigation. Camera video and live logs are never cached.

## Homelab views

- **Overview:** cluster and workload health, active issues, resources, activity, and services.
- **Cluster:** nodes, namespaces, workloads, pods, resource history, pod details, and live logs.
- **Deployments:** commit-to-live evidence across GitHub Actions, GHCR, Argo CD, K3s, and pods.
- **Services:** private HTTPS endpoints, latency, certificates, Argo health, versions, and pod count.

The browser talks only to the dashboard's same-origin server. A separate ClusterIP-only gateway
holds Kubernetes, Argo, Prometheus, GitHub, and service-probe access. Its Kubernetes ServiceAccount
is read-only and cannot read Secrets, mutate resources, or exec into pods.

## Local development

Requirements: Bun 1.3.14+, Docker for image checks, and `kubectl` for manifest rendering.

```bash
bun install --frozen-lockfile
bun run dev
```

The application listens on `http://localhost:3000`.

The private DumQ tool API requires `DUMQ_TOOL_TOKEN`. Generate a token with at least 32 random
bytes and put it in your ignored local environment file:

```bash
openssl rand -hex 32
```

For production, store only `DUMQ_TOOL_TOKEN` in Infisical project
`1617f220-140c-4a04-a8e7-468a71e4ff50`, environment `prod`, path `/tool-api`. The dumachine overlay
projects that path to `dum-dashboard-tool-secrets`. Only the dashboard container reads this Secret,
through an explicit `secretKeyRef`. Do not add the Secret to `envFrom` or add an Ingress path for
`/api/tools`.

## Quality checks

```bash
bun run test
bun run lint
bun run fmt:check
bun run build
bun run build:gateway
kubectl kustomize k8s/overlays/dumachine >/tmp/dum-dashboard-rendered.yml
bash scripts/check-readonly-rbac.sh
bash scripts/check-tailnet-boundary.sh
bash scripts/check-tool-api-manifests.sh
```

## Deployment

Changes enter the protected `v1` branch through a passing pull request. GitHub Actions builds two
immutable SHA-tagged images, then updates the bot-managed `deploy` branch watched by Argo CD:

- `ghcr.io/isolumi/dum-dashboard`
- `ghcr.io/isolumi/homelab-gateway`

It then updates only `k8s/overlays/dumachine/kustomization.yml`; Argo CD performs the rollout.
Application workloads should not be applied manually. The separate
`k8s/bootstrap/traefik-tailscale-only.yml` cluster setting restricts Traefik to Tailscale's IPv4
range; private DNS alone is not treated as access control.

See [Homelab Dashboard Operations](docs/homelab-dashboard-operations.md) for copyable Secret setup,
GitOps bootstrap, verification, security checks, and rollback commands.

## Main directories

- `src/routes/_layout/homelab/` — React Homelab views.
- `gateway/` — read-only cluster and external-source gateway.
- `shared/homelab/` — exact contracts and health rules.
- `k8s/base/` — reusable dashboard and gateway resources.
- `k8s/overlays/dumachine/` — dumachine configuration, HTTPS, and network policy.
- `k8s/argocd/` — Argo CD Applications and Prometheus values.
- `k8s/bootstrap/` — explicitly applied cluster-level security bootstrap.

### Personal spending

The Spending card and /spending share a per-tab snapshot. The dashboard server requests a monthly projection from the self-hosted personal ledger. This is separate from the shared Monies balance and does not use its credentials. Only the server can call the ledger with the dedicated read-only bearer token.

Provision the same random 32-byte token in the dumq-spending Secret (key token) in both namespaces, then roll out both workloads. The dashboard maps this to DUMQ_SPENDING_TOKEN. Leaving it unset disables the spending feed without preventing dashboard startup. Never use a tool or database credential here.
