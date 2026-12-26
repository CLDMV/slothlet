/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/framework-files-pinned.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:33-08:00 (1797844293)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The files of slothlet's own are pinned when it loads: a frame of its own passes over only when its
 * script is one of the hashes its own files held then, and never by what the file on disk holds later (#1756).
 *
 * @description
 * The walk passes over slothlet's own frames by their path and the script they run in. What that script is compared
 * with is the list the build wrote into the package: the hash of every file of slothlet's own, by path, from the bytes
 * Node loads. A file changed on disk after the package loaded — a comment appended, the tree moved away, another
 * source written over a file — does not put its hash in the walk's way, and code compiled under the file's name from
 * what the disk now holds is read as the evaluated code it is. A loader that transforms slothlet's own source runs the
 * files' code in scripts no hash in the list holds: each file of slothlet's own compares the script its own code runs
 * in with the list at its load, and one the list does not hold stands the comparison down and the frames are taken by
 * their path, as under vitest's runner (#714).
 *
 * Every row runs in a child process of its own, on a copy of the package the child itself builds and then changes —
 * never on the repository's own files. The untouched copy's answers (`base`) are the ones the changed copies have to
 * answer as: the first calls of an instance built before the change answer "c" under rules a→b, a→c and b→c with the
 * permission system on, the frames of slothlet's own on the stack of a call still pass over, and code compiled under
 * `api-manager.mjs`'s name from another source reads as evaluated code. Under a transforming hook the foreign compile is not told apart — the
 * comparison is stood down — and that limit is the row's answer, as it is under vitest (#714).
 *
 * One row arms the attack the decision has to survive: a module leaf with no rule of its own replaces the capturer of
 * stack frames with one that hands a frame at the api manager's file, compiled from a source nothing lists, and plants
 * the shapes the open decision window used to leave — an accessor on `Error.prepareStackTrace` whose getter serves a
 * trace of its own, the `Error` constructor swapped for a Proxy that serves the same, an `Error` subclass on the
 * global, and a concurrent load of a file of slothlet's own — while the first instance is built, and the host loads
 * the files of the split that first load now afterwards. The decision was made before any module file was imported, so
 * none of it moves it: the rows read it again after an instance in every config — eager and lazy, async and live, the
 * permission system none, off, on and disabled — and after two instances started at once, the compiles inside the
 * trusted leaf's run stay refused under every name, the api manager's own included, and the frames of slothlet's own
 * pass over as they did (#1756). In the built copy one of the late files is changed on disk first and stays in neither
 * list, so it loads and its own frames read as evaluated code.
 *
 * The rows that do not prove the check another way — the hook rows through the stand-down it makes, `updated` and
 * `upgraded` through the refusal of the release flow — each carry a late edited file: a file of slothlet's own edited
 * on the disk after the instances were built refuses on its import with `SLOTHLET_UPGRADED_ON_DISK`, which only the
 * check's read produces, so a row whose check is inert answers with its own (#1756, #2111).
 *
 * One row swaps the release in under a running process: instances across the twelve configs were built before it, and
 * each feature of slothlet's own that first loads now refuses with `SLOTHLET_UPGRADED_ON_DISK`, from the list on disk
 * read once on that load and never on a call path (#1756, #2111). The calls into the running instances answer as
 * before, a module's import of a late feature is refused as it was, a file in neither list loads with its own frames
 * read as evaluated code, a faked list on disk can only cause the refusal and never trust, and a fresh process on the
 * new build answers as its own.
 *
 * @module tests/vitests/suites/permissions/framework-files-pinned
 */

import { describe, it, expect, beforeAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = path.join(ROOT, "api_tests", "api_test_1756_framework_files_pinned", "run.mjs");
const DIST = path.join(ROOT, "dist");

/** What the untouched copy answers: every changed copy answers the same, the forge excepted. */
const UNTOUCHED = {
	plain: { ok: true, value: "c" },
	go: { ok: true, value: "c" },
	ownFrames: { found: true, evaluated: false, shorthand: true },
	foreignProbe: { found: true, evaluated: true, shorthand: false }
};

/** Files loaded after the rest of the package, and one loaded with it: all of them are in the list. */
const LAZY_LISTED = {
	"lib/processors/typescript.mjs": true,
	"lib/helpers/module-discovery.mjs": true,
	"lib/handlers/api-manager.mjs": true
};

/** The configs the permission rows run: mode, runtime and caller attribution. */
const EIGHT_CONFIGS = [
	["eager", "async", "precise"],
	["eager", "async", "fast"],
	["eager", "live", "precise"],
	["eager", "live", "fast"],
	["lazy", "async", "precise"],
	["lazy", "async", "fast"],
	["lazy", "live", "precise"],
	["lazy", "live", "fast"]
];

/** What a host-compiled compile answers when the trusted leaf's run calls it, under the async runtime: refused. */
const CODE_REFUSED = { ok: false, code: "PERMISSION_DENIED" };

/** The live runtime's own refusal, for the compile it cannot attribute at all (the ordinary name's frame). */
const CODE_REFUSED_LIVE = { ok: false, code: "CONTEXT_NOT_ACTIVE_SELF" };

/** What a file of slothlet's own edited on the disk after the instances were built answers on its late import: the
 * load-time check reads the list on disk on that load and refuses the feature the file carries (#1756, #2111). */
const EDITED_REFUSED = { ok: false, code: "SLOTHLET_UPGRADED_ON_DISK" };

/** What each scenario answers: the untouched answers, with the row's own additions. */
const EXPECTED = {
	// Host-compiled code the trusted leaf's run calls, compiled under a `.cjs` name under the package's folder, under
	// the built-ins registry's own name, and under an ordinary name: every one is refused in every config — none of
	// them is the leaf's code (#1756). On the live runtime the registry and ordinary names answer the live runtime's
	// own refusal: the registry's file is no framework path (it stands for the built-in member it wraps), so the
	// frames such a compile leaves are not attributable there, and it refuses them closed.
	base: {
		...UNTOUCHED,
		edited: EDITED_REFUSED,
		codes: EIGHT_CONFIGS.map(([mode, runtime, attribution]) => ({
			mode,
			runtime,
			attribution,
			codes: {
				cjs: CODE_REFUSED,
				registry: runtime === "live" ? CODE_REFUSED_LIVE : CODE_REFUSED,
				ordinary: runtime === "live" ? CODE_REFUSED_LIVE : CODE_REFUSED
			}
		}))
	},
	comment: { ...UNTOUCHED, edited: EDITED_REFUSED },
	moved: { ...UNTOUCHED, edited: EDITED_REFUSED },
	forged: { ...UNTOUCHED, edited: EDITED_REFUSED, forgeProbe: { found: true, evaluated: true, shorthand: false } },
	// Under a transforming hook — every file of slothlet's own, all of them but frame-placement's, or the named
	// files alone — the load-time checks set the comparison down, and the foreign compile is not told apart, the
	// limit the rows answer as (#1756).
	hook: { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	"hook-except-frame-placement": { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	"hook-unified-wrapper": { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	"hook-context-async": { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	"hook-api-manager": { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	updated: {
		ownFrames: UNTOUCHED.ownFrames,
		foreignProbe: { found: true, evaluated: false, shorthand: true },
		configs: EIGHT_CONFIGS.map(([mode, runtime, attribution]) => ({
			mode,
			runtime,
			attribution,
			plain: { ok: true, value: "c" },
			go: { ok: true, value: "c" }
		}))
	},
	list: {
		...UNTOUCHED,
		edited: EDITED_REFUSED,
		list: {
			missing: [],
			wrong: [],
			extra: [],
			listsItself: false,
			lazy: LAZY_LISTED,
			files: true
		}
	},
	edited: {
		...UNTOUCHED,
		edited: EDITED_REFUSED
	}
};

/** The host compiles the armed scenario's trusted leaf's run calls, under every name the walk has to read as not the
 * leaf's: every one is refused in every config, and on the live runtime the registry and ordinary names answer the
 * live runtime's own refusal, as the ordinary name does untouched — the frames such a compile leaves are not
 * attributable there, and it refuses them closed. */
const ARMED_CODES = EIGHT_CONFIGS.map(([mode, runtime, attribution]) => ({
	mode,
	runtime,
	attribution,
	codes: {
		cjs: CODE_REFUSED,
		registry: runtime === "live" ? CODE_REFUSED_LIVE : CODE_REFUSED,
		ordinary: runtime === "live" ? CODE_REFUSED_LIVE : CODE_REFUSED,
		"api-manager": CODE_REFUSED
	}
}));

/** The configs the armed scenario's decision rows run: mode by runtime by the permission system none, off, on and
 * disabled. */
const DECISION_CONFIGS = [
	["eager", "async", "none"],
	["eager", "async", "off"],
	["eager", "async", "on"],
	["eager", "async", "disabled"],
	["eager", "live", "none"],
	["eager", "live", "off"],
	["eager", "live", "on"],
	["eager", "live", "disabled"],
	["lazy", "async", "none"],
	["lazy", "async", "off"],
	["lazy", "async", "on"],
	["lazy", "async", "disabled"],
	["lazy", "live", "none"],
	["lazy", "live", "off"],
	["lazy", "live", "on"],
	["lazy", "live", "disabled"]
];

/** What each decision row answers: the decision the startup loads made, with the comparison still up — nothing the
 * leaf's top level planted, in any config, moved it. */
const ARMED_DECISION = DECISION_CONFIGS.map(([mode, runtime, permissions]) => ({
	mode,
	runtime,
	permissions,
	transformed: false,
	foreignProbe: { found: true, evaluated: true, shorthand: false }
}));

/** What the two instances starting at once answer: the same decision, neither build having moved it. */
const ARMED_TOGETHER = { instances: 2, transformed: false, foreignProbe: { found: true, evaluated: true, shorthand: false } };

/** What the armed scenario's late files answer, by build: the changed-on-disk file is the built copy's row alone. */
const ARMED_LATE = ["sanitize.mjs", "files.mjs", "i18n.mjs", "lib/typegen/typegen.mjs"];

/** What the armed scenario answers, by build. In the built copy one of the late files is changed on disk first and
 * stays in neither list, so it loads and its own frames read as evaluated code; in a source checkout the list on disk
 * is the tree itself, so a changed file is the upgraded build's, and the upgraded scenario's rows carry the refusal
 * there. */
const ARMED_EXPECTED = {
	src: {
		...UNTOUCHED,
		late: ARMED_LATE,
		lateLoad: { ok: true },
		transformed: false,
		decision: ARMED_DECISION,
		together: ARMED_TOGETHER,
		codes: ARMED_CODES
	},
	dist: {
		...UNTOUCHED,
		late: ARMED_LATE,
		lateLoad: { ok: true },
		lateProbe: { found: true, evaluated: true },
		transformed: false,
		decision: ARMED_DECISION,
		together: ARMED_TOGETHER,
		codes: ARMED_CODES
	}
};

/** What a feature's first use answers once the release was swapped in: the refusal, until the process restarts. */
const UPGRADE_REFUSED = { ok: false, code: "SLOTHLET_UPGRADED_ON_DISK" };

/** The features of slothlet's own that first load after the swap, and the refusal each answers with. */
const UPGRADED_FEATURES = {
	"sanitize.mjs": UPGRADE_REFUSED,
	"i18n.mjs": UPGRADE_REFUSED,
	"files.mjs": UPGRADE_REFUSED,
	"lib/typegen/typegen.mjs": UPGRADE_REFUSED,
	"vite.mjs": UPGRADE_REFUSED
};

/** The twelve configs the running instances span: mode by runtime by the permission system's mode. */
const UPGRADE_CONFIGS = [
	["eager", "async", "on"],
	["eager", "async", "off"],
	["eager", "async", "disabled"],
	["eager", "live", "on"],
	["eager", "live", "off"],
	["eager", "live", "disabled"],
	["lazy", "async", "on"],
	["lazy", "async", "off"],
	["lazy", "async", "disabled"],
	["lazy", "live", "on"],
	["lazy", "live", "off"],
	["lazy", "live", "disabled"]
];

/** The calls into the running instances answer as before, after the swap as before it. */
const UPGRADED_CALLS = UPGRADE_CONFIGS.map(([mode, runtime, permissions]) => ({
	mode,
	runtime,
	permissions,
	plain: { ok: true, value: "c" },
	go: { ok: true, value: "c" }
}));

/** What the upgraded scenario answers, by build: the fake-list rows need the built copy's list, which is data. */
const UPGRADED_EXPECTED = {
	src: {
		features: UPGRADED_FEATURES,
		calls: UPGRADED_CALLS,
		moduleImport: { ok: false, code: "MODULE_INTERNAL_NOT_IMPORTABLE" },
		neither: { ok: true, frame: { found: true, evaluated: true } },
		fresh: { plain: "c", go: "c" }
	},
	dist: {
		features: UPGRADED_FEATURES,
		calls: UPGRADED_CALLS,
		moduleImport: { ok: false, code: "MODULE_INTERNAL_NOT_IMPORTABLE" },
		neither: { ok: true, frame: { found: true, evaluated: true } },
		fakePlanted: { ok: false, code: "SLOTHLET_UPGRADED_ON_DISK" },
		fakeEmpty: { ok: true },
		fresh: { plain: "c", go: "c" }
	}
};

/** The scenarios whose answers differ by build, and theirs by build. */
const PER_BUILD_EXPECTED = { armed: ARMED_EXPECTED, upgraded: UPGRADED_EXPECTED };

const SCENARIOS = [
	"base",
	"comment",
	"moved",
	"forged",
	"hook",
	"hook-except-frame-placement",
	"hook-unified-wrapper",
	"hook-context-async",
	"hook-api-manager",
	"list",
	"edited",
	"updated",
	"armed",
	"upgraded"
];

/**
 * The environment for a plain Node child: this worker's, without the variables that tell a process it is a vitest
 * worker, and with the build the child loads named. In a run against the build the vitest config's
 * `slothlet-dev` condition is stripped from `NODE_OPTIONS` the way `tests/test-conditional.mjs` strips it, so the
 * child's imports resolve to `dist/` and not back into `src/`.
 * @param {string} build - The build the child loads: `src` or `dist`.
 * @returns {Record<string, string>} The environment.
 */
function childEnv(build) {
	const env = { ...process.env };
	for (const key of Object.keys(env)) if (key.startsWith("VITEST") || key === "TINYPOOL_WORKER_ID") delete env[key];
	if (build === "dist") {
		const tokens = (env.NODE_OPTIONS ?? "").split(/\s+/u).filter(Boolean);
		const cleaned = [];
		for (let index = 0; index < tokens.length; index++) {
			const token = tokens[index];
			if (token === "--conditions" && index + 1 < tokens.length) {
				const conditions = tokens[index + 1].split(/[|,]/u).filter((one) => one !== "slothlet-dev");
				if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
				index += 1;
			} else if (token.startsWith("--conditions=")) {
				const conditions = token
					.slice("--conditions=".length)
					.split(/[|,]/u)
					.filter((one) => one !== "slothlet-dev");
				if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
			} else cleaned.push(token);
		}
		if (cleaned.length > 0) env.NODE_OPTIONS = cleaned.join(" ");
		else delete env.NODE_OPTIONS;
	}
	env.SLOTHLET_ROW_BUILD = build;
	return env;
}

/**
 * Run the child for one scenario against one build, and read its line.
 * @param {string} scenario - The scenario.
 * @param {string} build - The build.
 * @param {Array<string>} [extraConditions] - Conditions set on the child besides the build's own.
 * @returns {{status: number|null, out: object}} The child's exit status and its line.
 */
function runChild(scenario, build, extraConditions = []) {
	const conditions = [...(build === "src" ? ["slothlet-dev"] : []), ...extraConditions];
	const flags = conditions.length > 0 ? [`--conditions=${conditions.join(",")}`] : [];
	const result = spawnSync(process.execPath, [...flags, SCRIPT, scenario], {
		cwd: ROOT,
		env: childEnv(build),
		encoding: "utf8",
		timeout: 180000
	});
	let out = null;
	for (const line of String(result.stdout).split("\n")) {
		if (!line.startsWith("FRAMEWORK-FILES ")) continue;
		try {
			out = JSON.parse(line.slice("FRAMEWORK-FILES ".length));
		} catch {
			// Not the child's result line.
		}
	}
	if (out === null) throw new Error(`the child printed no result line (status ${result.status}):\n${String(result.stderr).slice(-2000)}`);
	return { status: result.status, out };
}

describe("the files of slothlet's own are pinned when it loads (#1756)", () => {
	describe.each([
		["src", fs.existsSync(path.join(ROOT, "src"))],
		["dist", fs.existsSync(DIST)]
	])("%s build", (build, present) => {
		// The `dist/` rows hold the same answers in a run against the build, where `dist/lib/` is the loaded tree;
		// there is nothing to run them against until the build has made one.
		describe.skipIf(!present)("the rows", () => {
			it.each(SCENARIOS)(`answers as the untouched copy does after the %s change (${build})`, (scenario) => {
				const { status, out } = runChild(scenario, build);
				expect(out).not.toBeNull();
				expect(status).toBe(0);
				expect(out.scenario).toBe(scenario);
				expect(out.build).toBe(build);
				for (const [key, expected] of Object.entries(PER_BUILD_EXPECTED[scenario]?.[build] ?? EXPECTED[scenario]))
					expect(out[key]).toEqual(expected);
				// The armed scenario's leaf holds the vite entry itself (its concurrent load), so its row reads the
				// edited file's refusal from the edited scenario's child: with the check inert that child's file
				// loads, and the row answers with its own (#1756, #2111).
				if (scenario === "armed") {
					const probe = runChild("edited", build);
					expect(probe.status).toBe(0);
					expect(probe.out.edited).toEqual(EDITED_REFUSED);
				}
			});
		});
		// With the `browser` condition set the list's file still resolves to the `node` one — `node` is named before
		// `browser` in the condition's blocks — so the child holds the list and the pinned comparison stays: the page
		// condition does not stand the walk's way down by handing the child an empty list (#1756).
		describe.skipIf(!present)(`the list's file resolves under the browser condition (${build})`, () => {
			it("answers as the untouched copy does", () => {
				const { status, out } = runChild("base", build, ["browser"]);
				expect(out).not.toBeNull();
				expect(status).toBe(0);
				expect(out.scenario).toBe("base");
				expect(out.build).toBe(build);
				for (const [key, expected] of Object.entries(EXPECTED.base)) expect(out[key]).toEqual(expected);
			});
		});
	});
});

describe("the lean walk's shorthand > eval'd code naming a file of slothlet's own (#1756)", () => {
	/** The frame walk, read once the suite's instance graph has run: the walk takes vitest's record of the files its
	 * runner compiled when it loads (#714). @type {{runtime_captureFrames: Function, toComparablePath: Function}|null} */
	let walk = null;

	/** The `sourceURL` comment the eval'd code is compiled with, naming the context manager's file. @type {string|null} */
	let evaluatedSource = null;

	/** The context manager's file, as the copy this run holds, and as the walk names it. @type {string|null} */
	let compiledPath = null;

	beforeAll(async () => {
		walk = await import("#handlers/frame-placement");
		const contextAsync = path.join(walk.FRAMEWORK_DIR, "lib/handlers/context-async.mjs");
		compiledPath = walk.toComparablePath(contextAsync);
		evaluatedSource = `//# sourceURL=${pathToFileURL(contextAsync).href}`;
	});

	it("is not given the shorthand: the frame is read as the evaluated code it is", () => {
		// The row also proves the load-time check runs: a file of slothlet's own edited on the disk after the
		// instances were built refuses on its late import, which only the check's read produces — with the check
		// inert the file loads and this row answers with its own (#1756, #2111).
		const probe = runChild("edited", "src");
		expect(probe.status).toBe(0);
		expect(probe.out.edited).toEqual(EDITED_REFUSED);
		const compiled = (0, eval)(
			`(function evaldUnderFrameworkName (captureFrames, record) { return record(captureFrames(24)); })\n${evaluatedSource}`
		);
		let full = null;
		let lean = null;
		compiled(walk.runtime_captureFrames, (capture) => {
			full = [...capture];
			lean = [...capture.lean()];
		});
		const frame = full.find((candidate) => candidate.path === compiledPath);
		expect(frame?.evaluated).toBe(true);
		const leanFrame = lean.find((candidate) => candidate.path === compiledPath);
		expect(leanFrame?.evaluated).toBe(true);
	});
});
