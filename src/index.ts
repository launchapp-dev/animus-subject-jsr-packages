import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-jsr-packages";
const VERSION = "0.1.0";
const SUBJECT_KIND = "jsr.package";
const DEFAULT_API_URL = "https://api.jsr.io";
const DEFAULT_WEB_URL = "https://jsr.io";

interface Config {
  apiUrl: string;
  webUrl: string;
  offset: number;
  limit: number;
  query: string;
  scope?: string;
  runtime?: string;
  localQuery?: string;
}

interface JsrRepository {
  id?: number | string;
  owner?: string;
  name?: string;
  updatedAt?: string;
  createdAt?: string;
  [key: string]: unknown;
}

interface JsrPackage {
  scope?: string;
  name?: string;
  description?: string;
  githubRepository?: JsrRepository | null;
  runtimeCompat?: Record<string, boolean | undefined>;
  updatedAt?: string;
  createdAt?: string;
  versionCount?: number;
  dependencyCount?: number;
  dependentCount?: number;
  score?: number | null;
  latestVersion?: string | null;
  whenFeatured?: string | null;
  isArchived?: boolean;
  readmeSource?: string;
  [key: string]: unknown;
}

interface JsrPackageSearchResponse {
  items?: JsrPackage[];
  total?: number;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("JSR_API_URL"), DEFAULT_API_URL),
    webUrl: normalizeBaseUrl(optionalEnv("JSR_WEB_URL"), DEFAULT_WEB_URL),
    offset: readNonNegativeInt(optionalEnv("JSR_OFFSET"), 0),
    limit: readPositiveInt(optionalEnv("JSR_LIMIT"), 50, 100),
    query: optionalEnv("JSR_QUERY") ?? "std",
    scope: optionalEnv("JSR_SCOPE"),
    runtime: optionalEnv("JSR_RUNTIME"),
    localQuery: optionalEnv("JSR_LOCAL_QUERY"),
  };
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength) : undefined;
}

function toIso(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function packageSource(pkg: JsrPackage): string {
  const scope = pkg.scope?.trim();
  const name = pkg.name?.trim();
  return scope && name ? `@${scope}/${name}` : "";
}

function encodeSource(source: string): string {
  return encodeURIComponent(source);
}

function decodeSource(value: string): string {
  return decodeURIComponent(value);
}

function packageSubjectId(pkg: JsrPackage | string): string {
  const source = typeof pkg === "string" ? pkg : packageSource(pkg);
  if (!/^@[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(source)) throw new Error(`expected JSR package source '@scope/name', got '${source}'`);
  return `${SUBJECT_KIND}:${encodeSource(source)}`;
}

function parsePackageSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const source = decodeSource(raw).trim();
  if (!/^@[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(source)) throw new Error(`expected id '${SUBJECT_KIND}:@scope/name', got '${id}'`);
  return source;
}

function splitPackageSource(source: string): { scope: string; name: string } {
  const match = source.match(/^@([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/);
  if (!match) throw new Error(`expected JSR package source '@scope/name', got '${source}'`);
  return { scope: match[1]!, name: match[2]! };
}

function packageUrl(pkg: JsrPackage | string, webUrl = DEFAULT_WEB_URL): string {
  const source = typeof pkg === "string" ? pkg : packageSource(pkg);
  return `${webUrl.replace(/\/+$/, "")}/${source}`;
}

function nativeStatus(pkg: JsrPackage): string {
  return pkg.isArchived ? "archived" : "active";
}

function statusFromPackage(pkg: JsrPackage): SubjectStatus {
  return pkg.isArchived ? "cancelled" : "done";
}

function priorityFromPackage(pkg: JsrPackage): number {
  const score = pkg.score ?? 0;
  const dependents = pkg.dependentCount ?? 0;
  if (score >= 95 || dependents >= 1_000) return 1;
  if (score >= 85 || dependents >= 100) return 2;
  if (score >= 70 || dependents >= 10) return 3;
  return 4;
}

function runtimeLabels(pkg: JsrPackage): string[] {
  return Object.entries(pkg.runtimeCompat ?? {})
    .filter(([, supported]) => supported === true)
    .map(([runtime]) => `runtime:${normalized(runtime)}`)
    .filter((label): label is string => Boolean(label));
}

function labelsFromPackage(pkg: JsrPackage): string[] {
  const labels = new Set<string>(["jsr", "package", nativeStatus(pkg)]);
  const scope = normalized(pkg.scope);
  const name = normalized(pkg.name);
  const latestMajor = pkg.latestVersion?.match(/^(\d+)\./)?.[1];
  if (scope) labels.add(`scope:${scope}`);
  if (name) labels.add(`name:${name}`);
  if (latestMajor) labels.add(`major:${latestMajor}`);
  for (const label of runtimeLabels(pkg)) labels.add(label);
  if (pkg.githubRepository) labels.add("github-source");
  if (pkg.whenFeatured) labels.add("featured");
  return [...labels];
}

function subjectFromPackage(pkg: JsrPackage, fetchedAt = new Date().toISOString(), webUrl = DEFAULT_WEB_URL): Subject {
  const source = packageSource(pkg);
  if (!source) throw new Error("JSR package record is missing scope or name");
  const createdAt = toIso(pkg.createdAt) ?? fetchedAt;
  const updatedAt = toIso(pkg.updatedAt) ?? createdAt;
  return {
    id: packageSubjectId(source),
    kind: SUBJECT_KIND,
    title: source,
    description: pkg.description ? `${source}: ${pkg.description}` : `JSR package ${source}`,
    status: statusFromPackage(pkg),
    created_at: createdAt,
    updated_at: updatedAt,
    labels: labelsFromPackage(pkg),
    assignee: pkg.scope,
    url: packageUrl(source, webUrl),
    native_status: nativeStatus(pkg),
    priority: priorityFromPackage(pkg),
    custom: {
      source,
      scope: pkg.scope,
      name: pkg.name,
      description: pkg.description,
      latest_version: pkg.latestVersion,
      version_count: pkg.versionCount,
      dependency_count: pkg.dependencyCount,
      dependent_count: pkg.dependentCount,
      score: pkg.score,
      created_at: pkg.createdAt,
      updated_at: pkg.updatedAt,
      when_featured: pkg.whenFeatured,
      is_archived: pkg.isArchived ?? false,
      readme_source: pkg.readmeSource,
      runtime_compat: pkg.runtimeCompat,
      github_repository: pkg.githubRepository,
      raw: pkg,
    },
  };
}

function matchesConfiguredFilters(config: Config, pkg: JsrPackage): boolean {
  const source = packageSource(pkg);
  if (!source) return false;
  if (config.scope && pkg.scope !== config.scope) return false;
  if (config.runtime && pkg.runtimeCompat?.[config.runtime] !== true) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    source,
    pkg.description,
    pkg.latestVersion,
    pkg.readmeSource,
    pkg.githubRepository?.owner,
    pkg.githubRepository?.name,
    ...runtimeLabels(pkg),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, pkg: JsrPackage, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, pkg)) return false;
  const subject = subjectFromPackage(pkg, new Date().toISOString(), config.webUrl);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class JsrPackagesClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`JSR API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<JsrPackage[]> {
    const response = await this.requestJson<JsrPackageSearchResponse>("/packages", { query: this.config.query });
    return response.items ?? [];
  }

  async get(source: string): Promise<JsrPackage> {
    const { scope, name } = splitPackageSource(source);
    return this.requestJson<JsrPackage>(`/scopes/${encodeURIComponent(scope)}/packages/${encodeURIComponent(name)}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: JsrPackagesClient; config: Config } | null = null;
  const runtime = (): { client: JsrPackagesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new JsrPackagesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const limit = listLimit(params, config.limit);
      const packages = await client.list();
      const filtered = packages.filter((pkg) => matchesFilters(config, pkg, params));
      const page = filtered.slice(config.offset, config.offset + limit);
      const fetchedAt = new Date().toISOString();
      return {
        subjects: page.map((pkg) => subjectFromPackage(pkg, fetchedAt, config.webUrl)),
        next_cursor: null,
        fetched_at: fetchedAt,
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromPackage(await client.get(parsePackageSubjectId(params.id)), new Date().toISOString(), config.webUrl);
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["active", "archived"],
        status_dispatch_hints: [
          { native_status: "active", status: "done" },
          { native_status: "archived", status: "cancelled" },
        ],
        custom_fields: [
          "source",
          "scope",
          "name",
          "description",
          "latest_version",
          "version_count",
          "dependency_count",
          "dependent_count",
          "score",
          "created_at",
          "updated_at",
          "when_featured",
          "is_archived",
          "readme_source",
          "runtime_compat",
          "github_repository",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.get("@std/assert");
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  JsrPackagesClient,
  labelsFromPackage,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  packageSource,
  packageSubjectId,
  packageUrl,
  parsePackageSubjectId,
  priorityFromPackage,
  runtimeLabels,
  splitPackageSource,
  statusFromPackage,
  subjectFromPackage,
  toIso,
};

export type { Config, JsrPackage, JsrPackageSearchResponse, JsrRepository };

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "JSR package search subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "JSR_API_URL", description: `Optional JSR API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "JSR_WEB_URL", description: `Optional JSR web base URL. Defaults to ${DEFAULT_WEB_URL}.`, required: false },
    { name: "JSR_QUERY", description: "Package search query for list requests. Defaults to std.", required: false },
    { name: "JSR_OFFSET", description: "Optional local package list offset. Defaults to 0.", required: false },
    { name: "JSR_LIMIT", description: "Optional maximum package count from 1 to 100. Defaults to 50.", required: false },
    { name: "JSR_SCOPE", description: "Optional local scope filter applied after search, such as std.", required: false },
    { name: "JSR_RUNTIME", description: "Optional runtime compatibility filter applied after search, such as deno, node, bun, browser, or workerd.", required: false },
    { name: "JSR_LOCAL_QUERY", description: "Optional local text query applied to package, repository, runtime, and version fields.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
