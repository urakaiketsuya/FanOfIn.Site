import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ArchetypeTaxonomyData } from "@gatcg/shared";
import { auditBuilds, auditSummary } from "../src/analysis/buildAudit.js";
import { writeJsonAtomic } from "../src/lib/atomicWrite.js";
import { loadReplay } from "./load-build-replay.js";
import { membership } from "../src/analysis/membershipReplay.js";

if (process.env.GATCG_FAST_MODE === "1") {
  console.log("Skipping consolidation audit for fast mode without taxonomy.");
  process.exit(0);
}
const root = fileURLToPath(new URL("../../", import.meta.url));
const file = "data/analysis/build-membership-audit.json";
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
const baseline = git("rev-parse", "HEAD").trim();
const before: ArchetypeTaxonomyData = JSON.parse(git("show", baseline + ":data/analysis/archetype-taxonomy.json"));
const prior = git("ls-tree", "--name-only", baseline, "--", file).trim()
  ? JSON.parse(git("show", baseline + ":" + file)) : undefined;
const { report, clusters, result, rows, cards } = await loadReplay();
if (!report.candidateDeckIds) throw new Error("Missing pre-consolidation memberships");
const after: ArchetypeTaxonomyData = JSON.parse(await readFile(root + "data/analysis/archetype-taxonomy.json", "utf8"));
const audit = auditBuilds(before, after, clusters, membership(report, result, rows, cards), prior?.monitors);
const output = { generatedAt: after.generatedAt, baselineAt: before.generatedAt, evidenceAt: report.generatedAt, ...audit };
const summary = auditSummary(audit);
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
if (process.env.GITHUB_ACTIONS && audit.status !== "clear") {
  const level = audit.errors.length ? "error" : "warning";
  const flags = audit.monitors.filter(m => m.warnings.length).map(m => m.name);
  console.log(`::${level}::Build consolidation · ${audit.counts.reassigned} reassigned, ${audit.counts.removed} missing, ` +
    `${audit.lostRoutes.length} lost routes, ${audit.lostTags.length} lost tags, ${audit.errors.length} errors. ` +
    (flags.length ? "Check " + flags.join(" and ") + ". " : "") + "See the refresh summary.");
}
if (audit.errors.length) process.exitCode = 1;
// Rechecking an already published snapshot must not erase its original comparison.
else if (prior?.generatedAt !== after.generatedAt || before.generatedAt !== after.generatedAt || audit.status !== "clear") {
  await writeJsonAtomic(root + file, output);
}
