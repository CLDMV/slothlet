/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/coverage/merge-browser-coverage.mjs
 *	@Date: 2026-06-02T00:00:00-07:00 (1780383600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T17:34:28-08:00 (1797298468)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Merge the browser-mode v8 coverage (the coverage-final.json of every coverage-browser folder — one
 * report per CI engine leg, `coverage-browser/` for a local run) into the node-suite coverage
 * (coverage/coverage-final.json) so the `!isNode` arms the browser run exercises are counted in the gate.
 *
 * LOCATION-BASED merge (not istanbul's union merge, which corrupts). The node (vite SSR transform) and
 * browser (vite client transform) runs produce per-file istanbul maps that are NOT byte-identical —
 * different statement/branch ids, sometimes different counts (dynamic-import wrapping adds nodes). A
 * union merge then invents phantom entries and turns covered lines into false-uncovered. Instead we
 * keep node's map + totals EXACTLY and, for each node statement/branch/function, look up the browser
 * entry at the SAME SOURCE LOCATION and ADD its hit count. Nothing node didn't already have is ever
 * added, so totals can't inflate; the browser only fills in arms node couldn't reach. Browser coverage
 * is scoped (see .configs/vitest.browser.config.mjs) to the arm-bearing files only.
 */

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Vitest's own coverage-map library, not the original istanbul-lib-coverage: @vitest/coverage-v8
// builds coverage-final.json's map using THIS library internally (createCoverageMap(), 5 call
// sites in its provider), so depending on it here tracks whatever vitest's coverage-v8 actually
// emits going forward, rather than a separately-maintained package vitest itself no longer uses.
import { createCoverageMap, createCoverageSummary } from "@vitest/istanbul-lib-coverage";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const NODE_FINAL = resolve(REPO, "coverage/coverage-final.json");
const NODE_SUMMARY = resolve(REPO, "coverage/coverage-summary.json");

/**
 * Every browser coverage report there is: `coverage-browser/` (a local run's single leg) and each
 * `coverage-browser-<engine>/` the coverage job downloaded from a CI leg. CI's legs land in
 * coverage-browser-<browser>/, so an explicit first argument still names a single report. A bare
 * `coverage-browser/` that coexists with downloaded leg reports is a stale copy of one of them, so it
 * is dropped rather than counted twice. A report with no entries (an engine the v8 provider does not
 * collect from) adds nothing.
 * @returns {string[]} The `coverage-final.json` paths found, in name order.
 */
function browserReports() {
	if (process.argv[2]) return [resolve(REPO, process.argv[2])];
	const found = [];
	for (const name of readdirSync(REPO).sort()) {
		if (name !== "coverage-browser" && !name.startsWith("coverage-browser-")) continue;
		const report = resolve(REPO, name, "coverage-final.json");
		if (existsSync(report)) found.push({ name, report });
	}
	const hasLeg = found.some((entry) => entry.name !== "coverage-browser");
	return (hasLeg ? found.filter((entry) => entry.name !== "coverage-browser") : found).map((entry) => entry.report);
}

function load(p) {
	if (!existsSync(p)) throw new Error(`coverage file missing: ${p}`);
	return JSON.parse(readFileSync(p, "utf8"));
}

/** Stable key for a source location; null when the location is absent/synthetic (won't be matched). */
const locKey = (loc) =>
	loc && loc.start && typeof loc.start.line === "number" && typeof loc.end?.line === "number"
		? `${loc.start.line}:${loc.start.column}-${loc.end.line}:${loc.end.column}`
		: null;

/** START-only key (line:column). Unique per entry — used as a fallback when a transform shifts an END. */
const startKey = (loc) =>
	loc && loc.start && typeof loc.start.line === "number" && typeof loc.start.column === "number"
		? `${loc.start.line}:${loc.start.column}`
		: null;

const node = load(NODE_FINAL);
const reports = browserReports();
if (reports.length === 0) throw new Error("coverage file missing: no coverage-browser*/coverage-final.json");

const filledFiles = new Set();
for (const report of reports)
for (const [file, b] of Object.entries(load(report))) {
	const n = node[file];
	if (!n) continue; // browser-only file — node is the base.

	// Index browser hit-counts by EXACT source location (primary), plus by START location (line:col,
	// fallback). Both runs transform the same source through vite (node = SSR, browser = client), so a
	// covered entry's full span usually matches byte-for-byte; the merge only ADDS hits to the identically
	// located node entry.
	const bStmt = {};
	const bStmtStart = {};
	for (const [id, loc] of Object.entries(b.statementMap)) {
		const k = locKey(loc);
		if (k) bStmt[k] = (bStmt[k] || 0) + b.s[id];
		const s = startKey(loc);
		if (s) (bStmtStart[s] = bStmtStart[s] || []).push(b.s[id]);
	}
	const bFn = {};
	const bFnStart = {};
	for (const [id, fn] of Object.entries(b.fnMap)) {
		const dl = fn.decl || fn.loc;
		const k = locKey(dl);
		if (k) bFn[k] = (bFn[k] || 0) + b.f[id];
		const s = startKey(dl);
		if (s) (bFnStart[s] = bFnStart[s] || []).push(b.f[id]);
	}
	// Branches keyed by the branch's OWN decl location (an arm such as an `if`'s implicit else has no
	// location of its own); arm-hits transfer by index to the node branch with the same arm count.
	const bBranch = {};
	for (const [id, br] of Object.entries(b.branchMap)) {
		const k = locKey(br.loc);
		if (k) (bBranch[k] = bBranch[k] || []).push(b.b[id]);
	}

	// Match exact full-span first; fall back to START line:col ONLY when full-span misses and node is
	// still uncovered. The fallback exists for one case: a vite transform (vitest's dynamic-import
	// wrapping) extends an entry's END column on the import line while its START stays put. A START
	// line:col is UNIQUE per entry, so this can never borrow a DIFFERENT sibling construct's hits (the
	// flaw of a line-level fallback) — it fills only when EXACTLY ONE browser entry shares that start and
	// is covered. Node map + totals never change; only hit-counts are added.
	for (const [id, loc] of Object.entries(n.statementMap)) {
		const h = bStmt[locKey(loc)];
		if (h) {
			n.s[id] += h;
			continue;
		}
		if (n.s[id] > 0) continue;
		const cands = bStmtStart[startKey(loc)];
		if (cands && cands.length === 1 && cands[0] > 0) n.s[id] += cands[0];
	}
	for (const [id, fn] of Object.entries(n.fnMap)) {
		const h = bFn[locKey(fn.decl || fn.loc)];
		if (h) {
			n.f[id] += h;
			continue;
		}
		if (n.f[id] > 0) continue;
		const cands = bFnStart[startKey(fn.decl || fn.loc)];
		if (cands && cands.length === 1 && cands[0] > 0) n.f[id] += cands[0];
	}
	for (const [id, br] of Object.entries(n.branchMap)) {
		const cands = bBranch[locKey(br.loc)];
		if (!cands) continue;
		const arms = cands.find((a) => a.length === n.b[id].length);
		if (arms) n.b[id].forEach((_, i) => (n.b[id][i] += arms[i] || 0));
	}
	filledFiles.add(file);
}

if (filledFiles.size === 0) {
	console.error(`No browser coverage entries matched the node coverage across ${reports.length} report(s) (${reports.join(", ")}).`);
	process.exit(1);
}

writeFileSync(NODE_FINAL, JSON.stringify(node));

// Regenerate coverage-summary.json from the merged map (badge/summary source).
const map = createCoverageMap(node);
const total = createCoverageSummary();
const summary = {};
for (const file of map.files()) {
	const fileSummary = map.fileCoverageFor(file).toSummary();
	summary[file] = fileSummary.data;
	total.merge(fileSummary);
}
writeFileSync(NODE_SUMMARY, JSON.stringify({ total: total.data, ...summary }));

console.log(`Location-based merge: filled browser hits into ${filledFiles.size} file(s) across ${reports.length} report(s) (node totals preserved).`);
