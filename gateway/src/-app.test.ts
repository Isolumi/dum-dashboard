import { describe, expect, it, vi } from "vitest";
import type { ClusterData } from "../../shared/homelab/contracts";
import { createGateway } from "./app";
import type { ApplicationCatalogEntry } from "./service-catalog";

const SOURCE_SHA = "1829d6ba3b55e66a2134ae64161b9e48ad39a197";
const API_REPOSITORY = "ghcr.io/isolumi/yootoob-mp3-api";
const FRONTEND_REPOSITORY = "ghcr.io/isolumi/yootoob-mp3-frontend";
const invalidReplicaValues = [-1, -0.5, 0.5, 1.5, Number.NaN, Infinity, "1", null];
const SECRET_REPLICA_MARKER = "SECRET_REPLICA_MARKER";
const YOOTOOB_APPLICATION: ApplicationCatalogEntry = {
  id: "yootoob-mp3",
  name: "Yootoob MP3",
  namespace: "yootoob-mp3",
  argoApplication: "yootoob-mp3-dumachine",
  github: {
    repository: "Isolumi/youtube-mp3",
    branch: "development",
    workflow: "build-images.yml",
  },
  workloads: [
    {
      kind: "Deployment",
      name: "yootoob-mp3-api",
      imageRepository: API_REPOSITORY,
      tracksSource: true,
    },
    {
      kind: "Deployment",
      name: "yootoob-mp3-frontend",
      imageRepository: FRONTEND_REPOSITORY,
      tracksSource: true,
    },
  ],
};

function validWorkflowSource() {
  return {
    repository: "Isolumi/youtube-mp3",
    branch: "development",
    name: "Build and publish images",
    status: "completed",
    conclusion: "success",
    commit: {
      sha: SOURCE_SHA,
      message: "Build production images",
      author: "Isolumi",
      committedAt: "2026-08-04T11:58:00Z",
      url: `https://github.com/Isolumi/youtube-mp3/commit/${SOURCE_SHA}`,
    },
    startedAt: "2026-08-04T11:58:00Z",
    completedAt: "2026-08-04T12:00:30Z",
    durationMs: 150_000,
    url: "https://github.com/Isolumi/youtube-mp3/actions/runs/987654321",
  };
}

function validArgoSource() {
  return {
    name: "yootoob-mp3-dumachine",
    namespace: "argocd",
    sync: { status: "Synced", revision: "feedfacefeedfacefeedfacefeedfacefeedface" },
    health: {
      status: "Healthy",
      message: "Application is healthy",
      lastTransitionAt: "2026-08-04T12:01:00Z",
    },
    operation: {
      phase: "Succeeded",
      message: "successfully synced",
      revision: "feedfacefeedfacefeedfacefeedfacefeedface",
      startedAt: "2026-08-04T12:00:00Z",
      finishedAt: "2026-08-04T12:01:00Z",
    },
    resources: [],
    images: [`${API_REPOSITORY}:${SOURCE_SHA}`, `${FRONTEND_REPOSITORY}:${SOURCE_SHA}`],
  };
}

function validArgoResource(index: number) {
  return {
    group: "apps",
    version: "v1",
    kind: "Deployment",
    namespace: "yootoob-mp3",
    name: `resource-${index}`,
    syncStatus: "Synced",
    healthStatus: "Healthy",
    healthMessage: null,
  };
}

function withLeadingHole<T>(values: readonly T[]): T[] {
  const sparse: T[] = [];
  sparse.length = values.length + 1;
  for (let index = 0; index < values.length; index += 1) sparse[index + 1] = values[index]!;
  return sparse;
}

function validClusterSource(): ClusterData {
  const workload = (name: string) => ({
    kind: "Deployment",
    name,
    namespace: "yootoob-mp3",
    status: "healthy" as const,
    desiredReplicas: 1,
    availableReplicas: 1,
    failureReason: null,
    restartIncrease15m: false,
    createdAt: "2026-08-04T10:00:00.000Z",
    revision: "1",
  });
  const pod = (name: "api" | "frontend", repository: string) => ({
    name: `yootoob-mp3-${name}-abc`,
    namespace: "yootoob-mp3",
    status: "healthy" as const,
    ready: true,
    restartCount: 0,
    node: "dumachine",
    image: `${repository}:${SOURCE_SHA}`,
    imageTag: `${repository}:${SOURCE_SHA}`,
    imageDigest: `sha256:${name === "api" ? "a".repeat(64) : "b".repeat(64)}`,
    containerImages: [
      {
        name,
        repository,
        reference: `${repository}:${SOURCE_SHA}`,
        tag: SOURCE_SHA,
        digest: `sha256:${name === "api" ? "a".repeat(64) : "b".repeat(64)}`,
      },
    ],
    createdAt: "2026-08-04T11:59:00Z",
  });

  return {
    nodes: [],
    namespaces: [],
    workloads: [workload("yootoob-mp3-api"), workload("yootoob-mp3-frontend")],
    pods: [pod("api", API_REPOSITORY), pod("frontend", FRONTEND_REPOSITORY)],
    events: [],
    resources: { current: [], history: [] },
  };
}

function validServiceProbeSource() {
  return [
    {
      entry: {
        id: "yootoob-mp3",
        name: "yootoob-mp3",
        description: "Private YouTube MP3 downloader",
        url: "https://yootoob.doh.lumilumi.xyz",
        applicationId: "yootoob-mp3",
        namespace: "yootoob-mp3",
        argoApplication: "yootoob-mp3-dumachine",
        workloads: [YOOTOOB_APPLICATION.workloads[0], YOOTOOB_APPLICATION.workloads[1]],
      },
      id: "yootoob-mp3",
      reachable: true,
      status: "healthy",
      latencyMs: 42,
      certificateExpiresAt: "2026-09-01T00:00:00.000Z",
      consecutiveFailures: 0,
    },
  ];
}

type DeploymentSource = "github" | "argocd" | "kubernetes";

function hostileDeploymentApp(source: DeploymentSource, value: unknown) {
  const values: Record<DeploymentSource, unknown> = {
    github: validWorkflowSource(),
    argocd: validArgoSource(),
    kubernetes: validClusterSource(),
  };
  values[source] = value;

  return createGateway({
    now: () => new Date("2026-08-04T12:02:00.000Z"),
    applications: [YOOTOOB_APPLICATION],
    providers: {
      deployments: (["github", "argocd", "kubernetes"] as const).map((providerSource) => ({
        source: providerSource,
        collect: async () => values[providerSource],
      })),
    },
  });
}

describe("gateway routes", () => {
  it("reports process health without contacting providers", async () => {
    let calls = 0;
    const app = createGateway({
      providers: {
        cluster: [
          {
            source: "kubernetes",
            collect: async () => {
              calls += 1;
              return { ignored: true };
            },
          },
        ],
      },
    });

    const response = await app.request("/healthz");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
    expect(calls).toBe(0);
  });

  it("catches the production break where /overview does not compose structured partial contracts", async () => {
    const app = createGateway({
      now: () => new Date("2026-08-04T00:00:00.000Z"),
      applications: [YOOTOOB_APPLICATION],
      providers: {
        cluster: [{ source: "kubernetes", collect: async () => validClusterSource() }],
        deployments: [
          {
            source: "github",
            collect: async () => {
              throw new Error("credential=private");
            },
          },
          { source: "argocd", collect: async () => validArgoSource() },
          { source: "kubernetes", collect: async () => validClusterSource() },
        ],
        services: [{ source: "service-probe", collect: async () => validServiceProbeSource() }],
      },
    });

    const response = await app.request("/overview");
    const body = await response.text();
    const snapshot = JSON.parse(body);

    expect(response.status).toBe(200);
    expect(snapshot).toMatchObject({
      data: {
        cluster: { readyNodes: 0, totalNodes: 0 },
        workloads: { healthy: 2, warning: 0, critical: 0, unknown: 0, total: 2 },
        argo: { status: "healthy", syncedApplications: 1, totalApplications: 1 },
        activeIssues: expect.any(Array),
        recentActivity: [
          expect.objectContaining({
            resource: "Application/yootoob-mp3-dumachine",
            source: "argocd",
            status: "healthy",
          }),
        ],
        services: [
          expect.objectContaining({
            name: "yootoob-mp3",
            url: "https://yootoob.doh.lumilumi.xyz",
          }),
        ],
      },
      status: "unknown",
      stale: true,
      sources: expect.arrayContaining([
        expect.objectContaining({ source: "kubernetes", status: "healthy", stale: false }),
        expect.objectContaining({
          source: "github",
          status: "unknown",
          stale: true,
          error: "GitHub unavailable",
        }),
        expect.objectContaining({ source: "argocd", status: "healthy", stale: false }),
        expect.objectContaining({ source: "service-probe", status: "healthy", stale: false }),
      ]),
    });
    expect(body).not.toContain("credential=private");
  });

  it("catches the production break where /overview does not bound recent activity", async () => {
    const cluster = validClusterSource();
    cluster.events = Array.from({ length: 75 }, (_, index) => ({
      id: `event-${index}`,
      namespace: "yootoob-mp3",
      resource: `Deployment/workload-${index}`,
      status: "healthy",
      reason: "Reconciled",
      message: `Workload ${index} reconciled.`,
      observedAt: `2026-08-04T00:${String(index % 60).padStart(2, "0")}:00.000Z`,
    }));
    const app = createGateway({
      now: () => new Date("2026-08-04T01:00:00.000Z"),
      providers: {
        cluster: [{ source: "kubernetes", collect: async () => cluster }],
      },
    });

    const response = await app.request("/overview");
    const snapshot = await response.json();

    expect(response.status).toBe(200);
    expect(snapshot.data?.recentActivity).toHaveLength(50);
  });

  it("catches the production break where critical cluster data is hidden by unknown sources", async () => {
    const cluster = validClusterSource();
    cluster.workloads[0]!.status = "critical";
    cluster.workloads[0]!.availableReplicas = 0;
    cluster.workloads[0]!.failureReason = "No replicas are available.";
    const app = createGateway({
      now: () => new Date("2026-08-04T01:00:00.000Z"),
      providers: {
        cluster: [{ source: "kubernetes", collect: async () => cluster }],
      },
    });

    const response = await app.request("/overview");
    const snapshot = await response.json();

    expect(snapshot.status).toBe("critical");
    expect(snapshot.data?.cluster.status).toBe("critical");
    expect(snapshot.data?.workloads).toMatchObject({ critical: 1, healthy: 1, total: 2 });
  });

  it("returns a safe partial deployment snapshot for a legacy Kubernetes pod", async () => {
    const sourceSha = "1829d6ba3b55e66a2134ae64161b9e48ad39a197";
    const app = createGateway({
      now: () => new Date("2026-08-04T12:02:00.000Z"),
      applications: [YOOTOOB_APPLICATION],
      providers: {
        deployments: [
          {
            source: "github",
            collect: async () => ({
              repository: "Isolumi/youtube-mp3",
              branch: "development",
              name: "Build and publish images",
              status: "completed",
              conclusion: "success",
              commit: {
                sha: sourceSha,
                message: "Build production images",
                author: "Isolumi",
                committedAt: "2026-08-04T11:58:00Z",
                url: `https://github.com/Isolumi/youtube-mp3/commit/${sourceSha}`,
              },
              startedAt: "2026-08-04T11:58:00Z",
              completedAt: "2026-08-04T12:00:30Z",
              durationMs: 150_000,
              url: "https://github.com/Isolumi/youtube-mp3/actions/runs/987654321",
            }),
          },
          {
            source: "kubernetes",
            collect: async () => ({
              nodes: [],
              namespaces: [],
              events: [],
              resources: { current: [], history: [] },
              workloads: [
                {
                  kind: "Deployment",
                  name: "yootoob-mp3-api",
                  namespace: "yootoob-mp3",
                  status: "healthy",
                  desiredReplicas: 1,
                  availableReplicas: 1,
                  failureReason: null,
                  restartIncrease15m: false,
                },
              ],
              pods: [
                {
                  name: "yootoob-mp3-api-legacy",
                  namespace: "yootoob-mp3",
                  status: "healthy",
                  ready: true,
                  restartCount: 0,
                  node: "dumachine",
                  image: `ghcr.io/isolumi/yootoob-mp3-api@sha256:${"a".repeat(64)}`,
                  imageTag: `ghcr.io/isolumi/yootoob-mp3-api:${sourceSha}`,
                  imageDigest: `sha256:${"a".repeat(64)}`,
                  createdAt: "2026-08-04T11:59:00Z",
                  rawPayload: "credential=private stack=/secret/provider.ts:42",
                },
              ],
            }),
          },
        ],
      },
    });

    const response = await app.request("/deployments");
    const responseBody = await response.text();

    expect(response.status).toBe(200);
    expect(responseBody).not.toContain("credential=private");
    expect(responseBody).not.toContain("/secret/provider.ts");
    expect(JSON.parse(responseBody)).toMatchObject({
      status: "unknown",
      stale: true,
      data: {
        applications: [
          {
            workflow: { status: "healthy" },
            rollout: { status: "unknown" },
          },
        ],
      },
      sources: [
        { source: "github", status: "healthy", stale: false },
        {
          source: "kubernetes",
          status: "unknown",
          stale: true,
          error: "Kubernetes unavailable",
        },
      ],
    });
  });

  it.each([
    {
      name: "a WorkflowRun accessor",
      source: "github" as const,
      create: () => {
        let calls = 0;
        const value = Object.defineProperty(validWorkflowSource(), "status", {
          get() {
            calls += 1;
            throw new Error("workflow-getter-secret");
          },
        });
        return { value, calls: () => calls };
      },
    },
    {
      name: "an Argo accessor",
      source: "argocd" as const,
      create: () => {
        let calls = 0;
        const value = Object.defineProperty(validArgoSource(), "images", {
          get() {
            calls += 1;
            throw new Error("argo-getter-secret");
          },
        });
        return { value, calls: () => calls };
      },
    },
    {
      name: "a transparent WorkflowRun proxy",
      source: "github" as const,
      create: () => ({ value: new Proxy(validWorkflowSource(), {}), calls: () => 0 }),
    },
    {
      name: "a transparent Argo proxy",
      source: "argocd" as const,
      create: () => ({ value: new Proxy(validArgoSource(), {}), calls: () => 0 }),
    },
    {
      name: "a transparent ClusterData proxy",
      source: "kubernetes" as const,
      create: () => ({ value: new Proxy(validClusterSource(), {}), calls: () => 0 }),
    },
    {
      name: "an unknown WorkflowRun accessor",
      source: "github" as const,
      create: () => {
        let calls = 0;
        const value = Object.defineProperty(validWorkflowSource(), "unknown", {
          get() {
            calls += 1;
            throw new Error("workflow-extra-getter-secret");
          },
        });
        return { value, calls: () => calls };
      },
    },
    {
      name: "a sparse Argo image array",
      source: "argocd" as const,
      create: () => {
        const value = validArgoSource();
        value.images = withLeadingHole(value.images);
        return { value, calls: () => 0 };
      },
    },
    {
      name: "a revoked WorkflowRun proxy",
      source: "github" as const,
      create: () => {
        const revoked = Proxy.revocable(validWorkflowSource(), {});
        revoked.revoke();
        return { value: revoked.proxy, calls: () => 0 };
      },
    },
    {
      name: "a revoked Argo proxy",
      source: "argocd" as const,
      create: () => {
        const revoked = Proxy.revocable(validArgoSource(), {});
        revoked.revoke();
        return { value: revoked.proxy, calls: () => 0 };
      },
    },
    {
      name: "a revoked ClusterData proxy",
      source: "kubernetes" as const,
      create: () => {
        const revoked = Proxy.revocable(validClusterSource(), {});
        revoked.revoke();
        return { value: revoked.proxy, calls: () => 0 };
      },
    },
  ])("returns HTTP 200 Unknown for $name", async ({ source, create }) => {
    const hostile = create();
    const response = await hostileDeploymentApp(source, hostile.value).request("/deployments");
    const body = await response.text();
    const error = {
      github: "GitHub unavailable",
      argocd: "Argo CD unavailable",
      kubernetes: "Kubernetes unavailable",
    }[source];

    expect(response.status).toBe(200);
    expect(hostile.calls()).toBe(0);
    expect(body).not.toContain("getter-secret");
    expect(JSON.parse(body)).toMatchObject({
      status: "unknown",
      stale: true,
      sources: expect.arrayContaining([
        expect.objectContaining({ source, status: "unknown", stale: true, error }),
      ]),
    });
  });

  it("returns fixed Unknown Argo evidence for a whitespace-only revision", async () => {
    const whitespaceMarker = "\t \n";
    const malformed = validArgoSource();
    malformed.sync.revision = whitespaceMarker;
    const response = await hostileDeploymentApp("argocd", malformed).request("/deployments");
    const body = await response.text();
    const snapshot = JSON.parse(body);

    expect(response.status).toBe(200);
    expect(body).not.toContain(JSON.stringify(whitespaceMarker));
    expect(body).not.toContain("invalid source payload");
    expect(snapshot).toMatchObject({
      status: "unknown",
      stale: true,
      sources: expect.arrayContaining([
        expect.objectContaining({
          source: "argocd",
          status: "unknown",
          stale: true,
          error: "Argo CD unavailable",
        }),
      ]),
    });
  });

  it.each(
    (["desiredReplicas", "availableReplicas"] as const).flatMap((field) =>
      invalidReplicaValues.map((value) => ({ field, value })),
    ),
  )("returns HTTP 200 Unknown for an invalid Kubernetes $field value", async ({ field, value }) => {
    const cluster = validClusterSource();
    (cluster.workloads[0] as Record<typeof field, unknown>)[field] = value;

    const response = await hostileDeploymentApp("kubernetes", cluster).request("/deployments");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("unknown");
    expect(body.sources).toContainEqual(
      expect.objectContaining({ source: "kubernetes", status: "unknown" }),
    );
    expect(body.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: "deployment-workload-unavailable",
          status: "unknown",
          reason: "Deployment evidence for yootoob-mp3-api is unavailable.",
          evidence: { desiredReplicas: null, availableReplicas: null },
        }),
      ]),
    );
  });

  it.each(["desiredReplicas", "availableReplicas"] as const)(
    "does not expose a non-number Kubernetes %s value",
    async (field) => {
      const cluster = validClusterSource();
      (cluster.workloads[0] as Record<typeof field, unknown>)[field] = SECRET_REPLICA_MARKER;

      const response = await hostileDeploymentApp("kubernetes", cluster).request("/deployments");
      const body = await response.text();
      const snapshot = JSON.parse(body);

      expect(response.status).toBe(200);
      expect(body).not.toContain(SECRET_REPLICA_MARKER);
      expect(snapshot.status).toBe("unknown");
      expect(snapshot.sources).toContainEqual(
        expect.objectContaining({ source: "kubernetes", status: "unknown" }),
      );
    },
  );

  it.each([
    {
      name: "Argo resources at the limit",
      value: () => ({
        ...validArgoSource(),
        resources: Array.from({ length: 256 }, (_, index) => validArgoResource(index)),
      }),
      expectedStatus: "healthy",
    },
    {
      name: "Argo resources at max plus one",
      value: () => ({
        ...validArgoSource(),
        resources: Array.from({ length: 257 }, (_, index) => validArgoResource(index)),
      }),
      expectedStatus: "unknown",
    },
    {
      name: "Argo images at the limit",
      value: () => ({
        ...validArgoSource(),
        images: Array.from({ length: 64 }, (_, index) =>
          index % 2 === 0
            ? `${API_REPOSITORY}:${SOURCE_SHA}`
            : `${FRONTEND_REPOSITORY}:${SOURCE_SHA}`,
        ),
      }),
      expectedStatus: "healthy",
    },
    {
      name: "Argo images at max plus one",
      value: () => ({
        ...validArgoSource(),
        images: Array.from({ length: 65 }, (_, index) =>
          index % 2 === 0
            ? `${API_REPOSITORY}:${SOURCE_SHA}`
            : `${FRONTEND_REPOSITORY}:${SOURCE_SHA}`,
        ),
      }),
      expectedStatus: "unknown",
    },
  ])("enforces the $name bound", async ({ value, expectedStatus }) => {
    const response = await hostileDeploymentApp("argocd", value()).request("/deployments");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      sources: expect.arrayContaining([
        expect.objectContaining({ source: "argocd", status: expectedStatus }),
      ]),
    });
  });

  it.each([
    { source: "github" as const, value: () => validWorkflowSource() },
    { source: "argocd" as const, value: () => validArgoSource() },
    { source: "kubernetes" as const, value: () => validClusterSource() },
  ])("accepts a valid null-prototype $source source", async ({ source, value }) => {
    const sourceValue = Object.assign(Object.create(null), value());
    const response = await hostileDeploymentApp(source, sourceValue).request("/deployments");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      sources: expect.arrayContaining([
        expect.objectContaining({ source, status: "healthy", stale: false }),
      ]),
    });
  });

  it.each(["/cluster", "/deployments", "/services"])(
    "returns an empty unknown snapshot before providers are configured for %s",
    async (path) => {
      const response = await createGateway().request(path);

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        data: null,
        status: "unknown",
        stale: true,
        issues: [],
        sources: [],
      });
    },
  );

  it.each(["1h", "6h", "24h", "7d"] as const)(
    "passes the validated %s history window only to window-aware cluster providers",
    async (window) => {
      const collect = vi.fn(async () => validClusterSource());
      const collectForWindow = vi.fn(async () => validClusterSource().resources);
      const provider = {
        source: "prometheus" as const,
        collect,
        collectForWindow,
      };

      const response = await createGateway({ providers: { cluster: [provider] } }).request(
        `/cluster?window=${window}`,
      );

      expect(response.status).toBe(200);
      expect(collectForWindow).toHaveBeenCalledWith(window, expect.any(AbortSignal));
      expect(collect).not.toHaveBeenCalled();
    },
  );

  it.each(["30d", "7D", "", "1h,7d"])(
    "rejects unsupported cluster history window %s before provider access",
    async (window) => {
      const collect = vi.fn(async () => validClusterSource());
      const collectForWindow = vi.fn(async () => validClusterSource().resources);
      const provider = {
        source: "prometheus" as const,
        collect,
        collectForWindow,
      };

      const response = await createGateway({ providers: { cluster: [provider] } }).request(
        `/cluster?window=${encodeURIComponent(window)}`,
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error: "Invalid history window" });
      expect(collect).not.toHaveBeenCalled();
      expect(collectForWindow).not.toHaveBeenCalled();
    },
  );
});

describe("compact machine inventory", () => {
  it("includes phases for active and completed pods with one collection and no image metadata", async () => {
    const data = validClusterSource();
    data.nodes = [{ name: "host", ready: true, status: "healthy", conditions: [] }];
    data.pods[0].phase = "Succeeded";
    data.pods[0].ready = false;
    data.pods[1].phase = "Pending";
    const collect = vi.fn(async () => data);
    const source = { source: "kubernetes" as const, collect };
    const app = createGateway({
      providers: { cluster: [source], services: [source], deployments: [source] },
    });
    const response = await app.request("/machines");
    expect(response.status).toBe(200);
    const result = (await response.json()) as { data: { pods: Record<string, unknown>[] } };
    expect(result.data.pods.map((p) => p.phase)).toEqual(["Succeeded", "Pending"]);
    expect(result.data.pods[0]).not.toHaveProperty("containerImages");
    expect(result.data.pods[0]).not.toHaveProperty("node");
    expect(collect).toHaveBeenCalledOnce();
  });
  it("only accepts fixed time ranges and does not require usage metrics for inventory", async () => {
    const machineHistory = vi.fn().mockRejectedValue(new Error("private error"));
    const podUsage = vi.fn().mockRejectedValue(new Error("private error"));
    const app = createGateway({ machineMetrics: { machineHistory, podUsage } });
    expect((await app.request("/machine-history?window=6h")).status).toBe(400);
    expect(machineHistory).not.toHaveBeenCalled();
    for (const range of ["5m", "1h", "24h", "7d"]) {
      expect((await app.request("/machine-history?window=" + range)).status).toBe(503);
    }
    expect(podUsage).not.toHaveBeenCalled();
    const response = await app.request("/pod-usage");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private");
  });
});
