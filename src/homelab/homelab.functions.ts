import { createServerFn } from "@tanstack/react-start";
import { zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";

import type {
  ClusterSnapshot,
  DeploymentSnapshot,
  JsonValue,
  OverviewSnapshot,
  PodDetail,
  ResourceWindow,
  ServiceSnapshot,
} from "@shared/homelab/contracts";
import { DeploymentSnapshotSchema } from "#/lib/homelab-schemas";
import { requireServerEnv } from "#/lib/runtime-env";
import { noStore } from "#/lib/server-auth";

const SNAPSHOT_TIMEOUT_MS = 5_000;
const DNS_LABEL = /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?$/;

function isKubernetesLabel(value: string): boolean {
  return value.length > 0 && value.length <= 63 && DNS_LABEL.test(value);
}

const KubernetesLabelSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(DNS_LABEL, "Invalid Kubernetes label");
const KubernetesSubdomainSchema = z
  .string()
  .min(1)
  .max(253)
  .refine((value) => value.split(".").every(isKubernetesLabel), {
    message: "Invalid Kubernetes subdomain",
  });

const HealthStatusSchema = z.enum(["healthy", "warning", "critical", "unknown"]);
const ResourceWindowSchema = z.enum(["1h", "6h", "24h", "7d"]);
const SourceNameSchema = z.enum(["kubernetes", "argocd", "prometheus", "github", "service-probe"]);
const TimestampSchema = z.string().datetime({ offset: true });
const EvidenceSchema = z.record(z.union([z.string(), z.number(), z.boolean(), z.null()]));
const HttpsUrlSchema = z
  .string()
  .url()
  .refine(
    (value) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    },
    { message: "must be an HTTPS URL without credentials" },
  );

const HealthIssueSchema = z
  .object({
    ruleId: z.string(),
    status: z.enum(["warning", "critical", "unknown"]),
    reason: z.string(),
    source: SourceNameSchema.nullable(),
    resource: z.string(),
    observedAt: TimestampSchema,
    evidence: EvidenceSchema,
  })
  .strict();

const SourceStateSchema = z
  .object({
    source: SourceNameSchema,
    status: HealthStatusSchema,
    observedAt: TimestampSchema,
    stale: z.boolean(),
    error: z.string().optional(),
  })
  .strict();

const MetricPointSchema = z
  .object({ timestamp: TimestampSchema, value: z.number().finite() })
  .strict();
const ResourceNameSchema = z.enum(["cpu", "memory", "disk"]);
const CurrentResourceMetricSchema = z
  .object({
    resource: ResourceNameSchema,
    usagePercent: z.number().finite(),
    observedAt: TimestampSchema,
  })
  .strict();
const ResourceHistorySchema = z
  .object({
    resource: ResourceNameSchema,
    points: z.array(MetricPointSchema),
  })
  .strict();
const ResourceMetricsSchema = z
  .object({
    current: z.array(CurrentResourceMetricSchema),
    history: z.array(ResourceHistorySchema),
  })
  .strict();

const ServiceSummarySchema = z
  .object({
    name: z.string(),
    description: z.string(),
    status: HealthStatusSchema,
    url: HttpsUrlSchema,
    certificateExpiresAt: TimestampSchema.nullable(),
    probeLatencyMs: z.number().finite().nonnegative().nullable(),
    namespace: z.string().nullable(),
    workload: z.string().nullable(),
    image: z.string().nullable(),
    observedAt: TimestampSchema,
    reachable: z.boolean(),
    reason: z.string(),
    argoApplication: z.string().nullable(),
    argoStatus: HealthStatusSchema,
    relatedPodCount: z.number().int().nonnegative().nullable(),
    workloads: z.array(
      z
        .object({
          kind: z.string(),
          name: z.string(),
          status: HealthStatusSchema,
          version: z.string().nullable(),
          createdAt: TimestampSchema.nullable(),
          desiredReplicas: z.number().int().nonnegative().nullable(),
          availableReplicas: z.number().int().nonnegative().nullable(),
          podCount: z.number().int().nonnegative().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

const OverviewDataSchema = z
  .object({
    cluster: z
      .object({
        status: HealthStatusSchema,
        readyNodes: z.number().int().nonnegative(),
        totalNodes: z.number().int().nonnegative(),
      })
      .strict(),
    workloads: z
      .object({
        healthy: z.number().int().nonnegative(),
        warning: z.number().int().nonnegative(),
        critical: z.number().int().nonnegative(),
        unknown: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
      })
      .strict(),
    argo: z
      .object({
        status: HealthStatusSchema,
        syncedApplications: z.number().int().nonnegative(),
        totalApplications: z.number().int().nonnegative(),
      })
      .strict(),
    resources: ResourceMetricsSchema,
    activeIssues: z.array(HealthIssueSchema),
    recentActivity: z.array(
      z
        .object({
          id: z.string(),
          resource: z.string(),
          message: z.string(),
          status: HealthStatusSchema,
          occurredAt: TimestampSchema,
          source: SourceNameSchema.nullable(),
          url: HttpsUrlSchema.nullable(),
        })
        .strict(),
    ),
    services: z.array(ServiceSummarySchema),
  })
  .strict();

const PodSummarySchema = z
  .object({
    phase: z.string().optional(),
    name: KubernetesSubdomainSchema,
    namespace: KubernetesLabelSchema,
    status: HealthStatusSchema,
    ready: z.boolean(),
    restartCount: z.number().int().nonnegative(),
    node: z.string().nullable(),
    image: z.string().nullable(),
    imageTag: z.string().nullable(),
    imageDigest: z.string().nullable(),
    containerImages: z.array(
      z
        .object({
          name: KubernetesLabelSchema,
          repository: z.string().nullable(),
          reference: z.string().nullable(),
          tag: z.string().nullable(),
          digest: z.string().nullable(),
        })
        .strict(),
    ),
    createdAt: TimestampSchema,
  })
  .strict();

const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(JsonValueSchema),
  ]),
);

const PodDetailSchema: z.ZodType<PodDetail> = PodSummarySchema.extend({
  containers: z.array(
    z
      .object({
        name: KubernetesLabelSchema,
        image: z.string().nullable(),
        imageId: z.string().nullable(),
        ready: z.boolean(),
        restartCount: z.number().int().nonnegative(),
        state: z.enum(["running", "waiting", "terminated", "unknown"]),
        reason: z.string().nullable(),
      })
      .strict(),
  ),
  conditions: z.array(
    z
      .object({
        type: z.string(),
        status: z.string(),
        reason: z.string().nullable(),
        message: z.string().nullable(),
        lastTransitionAt: TimestampSchema.nullable(),
      })
      .strict(),
  ),
  rawStatus: z.record(JsonValueSchema),
}).strict();

export const PodDetailInputSchema = z
  .object({
    namespace: KubernetesLabelSchema,
    pod: KubernetesSubdomainSchema,
  })
  .strict();
const ClusterWindowInputSchema = z.object({ window: ResourceWindowSchema }).strict();

const ClusterDataSchema = z
  .object({
    nodes: z.array(
      z
        .object({
          name: z.string(),
          ready: z.boolean(),
          status: HealthStatusSchema,
          conditions: z.array(z.string()),
        })
        .strict(),
    ),
    namespaces: z.array(
      z
        .object({
          name: z.string(),
          status: HealthStatusSchema,
          workloadCount: z.number().int().nonnegative(),
          podCount: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    workloads: z.array(
      z
        .object({
          kind: z.string(),
          name: z.string(),
          namespace: z.string(),
          status: HealthStatusSchema,
          desiredReplicas: z.number().int().nonnegative(),
          availableReplicas: z.number().int().nonnegative(),
          failureReason: z.string().nullable(),
          restartIncrease15m: z.boolean(),
          createdAt: TimestampSchema.nullable(),
          revision: z.string().nullable(),
        })
        .strict(),
    ),
    pods: z.array(PodSummarySchema),
    events: z.array(
      z
        .object({
          id: z.string(),
          namespace: z.string(),
          resource: z.string(),
          status: HealthStatusSchema,
          reason: z.string(),
          message: z.string(),
          observedAt: TimestampSchema,
        })
        .strict(),
    ),
    resources: ResourceMetricsSchema,
  })
  .strict();

const ServiceDataSchema = z.object({ services: z.array(ServiceSummarySchema) }).strict();

function snapshotSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z
    .object({
      data: dataSchema.nullable(),
      status: HealthStatusSchema,
      observedAt: TimestampSchema,
      stale: z.boolean(),
      issues: z.array(HealthIssueSchema),
      sources: z.array(SourceStateSchema),
    })
    .strict();
}

const OverviewSnapshotSchema: z.ZodType<OverviewSnapshot> = snapshotSchema(OverviewDataSchema);
const ClusterSnapshotSchema: z.ZodType<ClusterSnapshot> = snapshotSchema(ClusterDataSchema);
const ServiceSnapshotSchema: z.ZodType<ServiceSnapshot> = snapshotSchema(ServiceDataSchema);

function unavailableError(): Error {
  const error = new Error("Homelab data unavailable");
  error.stack = undefined;
  return error;
}

function gatewayEndpointUrl(endpoint: string): URL {
  const url = new URL(requireServerEnv("GATEWAY_URL"));
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${endpoint}`;
  url.search = "";
  url.hash = "";
  return url;
}

function podDetailEndpointUrl(namespace: string, pod: string): URL {
  return gatewayEndpointUrl(`pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}`);
}

function clusterEndpointUrl(window: ResourceWindow): URL {
  const url = gatewayEndpointUrl("cluster");
  url.searchParams.set("window", window);
  return url;
}

async function requestGateway<T>(url: URL, schema: z.ZodType<T>): Promise<T> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    noStore();
    timeoutId = setTimeout(() => controller.abort(), SNAPSHOT_TIMEOUT_MS);
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-store",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw unavailableError();
    }
    return schema.parse(await response.json());
  } catch {
    throw unavailableError();
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function requestSnapshot<T>(endpoint: string, schema: z.ZodType<T>): Promise<T> {
  return requestGateway(gatewayEndpointUrl(endpoint), schema);
}

export async function loadHomelabOverview(): Promise<OverviewSnapshot> {
  return requestSnapshot("overview", OverviewSnapshotSchema);
}

export async function loadClusterSnapshot(): Promise<ClusterSnapshot> {
  return requestSnapshot("cluster", ClusterSnapshotSchema);
}

export async function loadClusterSnapshotForWindow(
  window: ResourceWindow,
): Promise<ClusterSnapshot> {
  return requestGateway(clusterEndpointUrl(window), ClusterSnapshotSchema);
}

export async function loadDeploymentSnapshot(): Promise<DeploymentSnapshot> {
  return requestSnapshot("deployments", DeploymentSnapshotSchema);
}

export async function loadServiceSnapshot(): Promise<ServiceSnapshot> {
  return requestSnapshot("services", ServiceSnapshotSchema);
}

export async function loadPodDetail(
  input: z.infer<typeof PodDetailInputSchema>,
): Promise<PodDetail> {
  const detail = await requestGateway(
    podDetailEndpointUrl(input.namespace, input.pod),
    PodDetailSchema,
  );
  if (detail.namespace !== input.namespace || detail.name !== input.pod) throw unavailableError();
  return detail;
}

export const getHomelabOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<OverviewSnapshot> => loadHomelabOverview(),
);

export const getClusterSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClusterSnapshot> => loadClusterSnapshot(),
);

export const getClusterSnapshotForWindow = createServerFn({ method: "GET" })
  .inputValidator(zodValidator(ClusterWindowInputSchema))
  .handler(async ({ data }): Promise<ClusterSnapshot> => loadClusterSnapshotForWindow(data.window));

export const getDeploymentSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<DeploymentSnapshot> => loadDeploymentSnapshot(),
);

export const getServiceSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<ServiceSnapshot> => loadServiceSnapshot(),
);

export const getPodDetail = createServerFn({ method: "GET" })
  .inputValidator(zodValidator(PodDetailInputSchema))
  .handler(async ({ data }): Promise<PodDetail> => loadPodDetail(data));

const machinePod = PodSummarySchema.pick({
  namespace: true,
  name: true,
  phase: true,
  ready: true,
  status: true,
  restartCount: true,
});
const machines = snapshotSchema(
  OverviewDataSchema.pick({ cluster: true, workloads: true, activeIssues: true }).extend({
    pods: z.array(machinePod).max(1024).nullable(),
    current: z.array(CurrentResourceMetricSchema),
  }),
);
export type MachineSnapshot = z.infer<typeof machines>;
export type MachinePod = z.infer<typeof machinePod>;
export const getMachineOverview = createServerFn({ method: "GET" }).handler(async () =>
  requestSnapshot("machines", machines),
);
const nullableValue = z.number().finite().nonnegative().nullable();
const series = z.array(MetricPointSchema).max(361);
const machineSeries = z
  .object({
    start: z.number(),
    end: z.number(),
    step: z.number().positive(),
    cpu: series,
    memory: series,
    disk: series,
    cores: nullableValue,
    ramGiB: nullableValue,
    diskGiB: nullableValue,
  })
  .strict();
export type MachineSeries = z.infer<typeof machineSeries>;
export const getMachineHistory = createServerFn({ method: "GET" })
  .inputValidator(zodValidator(z.enum(["5m", "1h", "24h", "7d"])))
  .handler(async ({ data }) => {
    const url = gatewayEndpointUrl("machine-history");
    url.searchParams.set("window", data);
    return requestGateway(url, machineSeries);
  });
const samples = z
  .array(z.tuple([z.number(), z.number().finite()]))
  .max(61)
  .optional();
const podUsage = z
  .array(
    z
      .object({
        namespace: KubernetesLabelSchema,
        name: KubernetesSubdomainSchema,
        cpu: nullableValue,
        memory: nullableValue,
        cpuHistory: samples,
        memoryHistory: samples,
        end: z.number().optional(),
      })
      .strict(),
  )
  .max(2048);
export type PodUsage = z.infer<typeof podUsage>;
export const getPodUsage = createServerFn({ method: "GET" }).handler(async () => {
  const url = gatewayEndpointUrl("pod-usage");
  url.searchParams.set("history", "1");
  return requestGateway(url, podUsage);
});
