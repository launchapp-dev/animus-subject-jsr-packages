import { describe, expect, it } from "vitest";
import {
  labelsFromPackage,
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
  type Config,
  type JsrPackage,
} from "./index";

const config: Config = {
  apiUrl: "https://api.jsr.io",
  webUrl: "https://jsr.io",
  offset: 0,
  limit: 50,
  query: "std",
};

const stdAssert: JsrPackage = {
  scope: "std",
  name: "assert",
  description: "Common assertion functions, especially useful for testing",
  githubRepository: {
    id: 648844885,
    owner: "denoland",
    name: "std",
    updatedAt: "2024-02-28T09:27:35.026866Z",
    createdAt: "2023-12-22T10:58:46.184838Z",
  },
  runtimeCompat: {
    browser: true,
    deno: true,
    node: true,
    workerd: true,
    bun: true,
  },
  updatedAt: "2024-02-28T09:27:35.026866Z",
  createdAt: "2023-12-22T10:58:46.184838Z",
  versionCount: 62,
  dependencyCount: 0,
  dependentCount: 1212,
  score: 100,
  latestVersion: "1.0.19",
  whenFeatured: null,
  isArchived: false,
  readmeSource: "jsdoc",
};

describe("JSR package helpers", () => {
  it("builds ids", () => {
    expect(packageSource(stdAssert)).toBe("@std/assert");
    expect(packageSubjectId(stdAssert)).toBe("jsr.package:%40std%2Fassert");
    expect(packageSubjectId("@std/assert")).toBe("jsr.package:%40std%2Fassert");
    expect(parsePackageSubjectId("jsr.package:%40std%2Fassert")).toBe("@std/assert");
    expect(parsePackageSubjectId("@std/assert")).toBe("@std/assert");
    expect(splitPackageSource("@std/assert")).toEqual({ scope: "std", name: "assert" });
    expect(() => parsePackageSubjectId("jsr.package:not-valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromPackage(stdAssert, "2026-05-30T19:00:00Z");
    expect(subject.id).toBe("jsr.package:%40std%2Fassert");
    expect(subject.kind).toBe("jsr.package");
    expect(subject.title).toBe("@std/assert");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("active");
    expect(subject.assignee).toBe("std");
    expect(subject.priority).toBe(1);
    expect(subject.created_at).toBe("2023-12-22T10:58:46.184Z");
    expect(subject.updated_at).toBe("2024-02-28T09:27:35.026Z");
    expect(subject.url).toBe("https://jsr.io/@std/assert");
    expect(subject.custom?.latest_version).toBe("1.0.19");
    expect(subject.custom?.version_count).toBe(62);
  });

  it("extracts package state", () => {
    expect(toIso("2024-02-28T09:27:35.026866Z")).toBe("2024-02-28T09:27:35.026Z");
    expect(packageUrl(stdAssert)).toBe("https://jsr.io/@std/assert");
    expect(nativeStatus(stdAssert)).toBe("active");
    expect(statusFromPackage(stdAssert)).toBe("done");
    expect(statusFromPackage({ ...stdAssert, isArchived: true })).toBe("cancelled");
    expect(priorityFromPackage(stdAssert)).toBe(1);
    expect(priorityFromPackage({ ...stdAssert, score: 60, dependentCount: 0 })).toBe(4);
    expect(runtimeLabels(stdAssert)).toEqual(["runtime:browser", "runtime:deno", "runtime:node", "runtime:workerd", "runtime:bun"]);
  });

  it("labels and filters records", () => {
    expect(labelsFromPackage(stdAssert)).toEqual([
      "jsr",
      "package",
      "active",
      "scope:std",
      "name:assert",
      "major:1",
      "runtime:browser",
      "runtime:deno",
      "runtime:node",
      "runtime:workerd",
      "runtime:bun",
      "github-source",
    ]);
    expect(matchesConfiguredFilters({ ...config, scope: "std", runtime: "deno" }, stdAssert)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, scope: "oak" }, stdAssert)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, runtime: "node" }, stdAssert)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "denoland" }, stdAssert)).toBe(true);
    expect(matchesFilters(config, stdAssert, { labels_all: ["jsr", "runtime:deno"] })).toBe(true);
    expect(matchesFilters(config, stdAssert, { labels_any: ["scope:oak", "scope:std"] })).toBe(true);
    expect(matchesFilters(config, stdAssert, { assignee: ["std"] })).toBe(true);
  });
});
