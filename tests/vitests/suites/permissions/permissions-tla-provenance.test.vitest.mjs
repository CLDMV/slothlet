/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-tla-provenance.test.vitest.mjs
 *	@Date: 2026-12-22T08:17:18-08:00 (1797956238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:42:12-08:00 (1797986532)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a file's own top-level evaluation starts while it waits on a module with a top-level `await`
 * another api file started loading runs as that file's module, with `caller.provenance` off as with it on (#2043).
 *
 * @description
 * Fixture `api_test_2043_tla` (an instance is built over its `api` folder; `lib` sits beside it):
 * ```
 * lib/shared.mjs    waits at its top level on a gate lib/gate.mjs settles
 * lib/shared2.mjs   waits at its top level on a gate lib/gate2.mjs settles
 * lib/bus.mjs       an EventEmitter; alpha and beta each register a listener on it at their top level
 * lib/util.mjs      a plain helper hub imports before plugin
 * api/alpha.mjs     starts loading shared.mjs with an import() it does not wait for; registers a bus listener
 * api/beta.mjs      imports shared.mjs and waits, starts loading shared2.mjs, reads the vault at its top level and
 *                   starts the timer, the async timer, the timer made by direct eval, the promise and the async
 *                   function there, each of which reads the vault once
 * api/gamma.mjs     imports shared2.mjs and waits (a load nested in beta's) and starts a timer there
 * api/hub.mjs       imports util.mjs first, and queues what plugin hands it as jobs of its own
 * api/plugin.mjs    hands its own top-level function to sup's and hub's timers through globals
 * api/sup.mjs       runs what plugin queues, queues what it hands as microtask jobs of its own, and fires the bus
 * api/vault.mjs     get() → "SECRET"; who() → metadata.caller()?.path
 * ```
 * Node's own loader evaluates a file waiting on a module with a top-level `await` in the flow that started the awaited
 * module, so `beta.mjs`'s top level runs in `alpha.mjs`'s load and `gamma.mjs`'s in `beta.mjs`'s. The rule the expected
 * values come from: what a file's own top-level evaluation starts runs as that file's module, under every setting of
 * `caller.provenance` (docs/PERMISSIONS.md, "Code a file starts while it loads"). On the async runtime with
 * `caller.provenance` off each job such an evaluation makes while another load is pending is made in the file's own
 * load — the job hook reads the stack once for it, and the job runs there; the live runtime pins what the file
 * registers to its load. Code another file hands over keeps running as whoever runs it, the trade
 * `caller.provenance` off makes, and runs as its definer with provenance on.
 *
 * The read at the file's own top level is refused in every config alike: the file is still loading while its top level
 * runs, and code of a file still loading has no `self` (docs/PERMISSIONS.md, "Code that enters another flow by
 * itself"). The timer's queued job, the async timer's own read past its first `await` (the read is the continuation's
 * own, not a function the continuation calls), the job of the timer the file's top level made by direct eval, the
 * continuation of the promise the file resolves after the load, the continuation of the async function it starts
 * there, the listener each of the two files registered on the bus fired from one of sup's jobs, and a timer of the
 * load nested in this one (gamma) are each read under seven rule sets: one of the files denied the vault, and no rule
 * at all. sup's and hub's routes are the handed-over code: what runs as the runner with provenance off runs as its
 * definer with it on.
 *
 * Each config and rule set runs in a Node process of its own, one instance alone in it: the handed-over code reaches
 * the other file's timer through `globalThis`, which instances in one process would share (see permissions-load-flow).
 *
 * @module tests/vitests/suites/permissions/permissions-tla-provenance
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AsyncContextManager } from "#handlers/context-async";
import { GENERATION_RECORD } from "#helpers/flow-stores";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2043_tla/api");
const CONTEXT_ASYNC_URL = pathToFileURL(path.resolve(ROOT, "src/lib/handlers/context-async.mjs")).href;
const PAIR_DIR = path.resolve(ROOT, "api_tests/api_test_2043_pair/api");
const DENIED = "PERMISSION_DENIED";
const SECRET = "SECRET";
const REFUSED = "CONTEXT_NOT_ACTIVE_SELF";

const MATRIX = [];
for (const attribution of ["precise", "fast"])
	for (const provenance of [false, true])
		for (const mode of ["eager", "lazy"])
			for (const runtime of ["async", "live"]) {
				// With provenance on the answer does not read the attribution, so it runs precise alone.
				if (provenance && attribution !== "precise") continue;
				MATRIX.push({ name: `${attribution} provenance ${provenance} ${mode}/${runtime}`, attribution, provenance, mode, runtime });
			}

/** The rule sets: one file's module path denied the vault, and no rule at all. */
const RULE_SETS = [
	{ key: "beta_denied", rules: "the module path beta denied", caller: "beta" },
	{ key: "alpha_denied", rules: "the module path alpha denied", caller: "alpha" },
	{ key: "plugin_denied", rules: "the module path plugin denied", caller: "plugin" },
	{ key: "sup_denied", rules: "the module path sup denied", caller: "sup" },
	{ key: "hub_denied", rules: "the module path hub denied", caller: "hub" },
	{ key: "gamma_denied", rules: "the module path gamma denied", caller: "gamma" },
	{ key: "no_rules", rules: "no rule", caller: null }
];

/** The routes: the vault read each job runs, or the caller record one of them reads out. */
const ROUTES = [
	"viaTopLevel",
	"viaTimer",
	"viaTimerWho",
	"viaTimerFile",
	"viaEvalTimer",
	"nested",
	"postLoadThen",
	"postLoadAsyncFn",
	"viaSup",
	"viaDirect",
	"viaDirectTop",
	"viaHub",
	"busAlpha",
	"busBeta"
];

/**
 * What a route gives under the rule set whose file is `who`, and `answer` under the rest.
 * @param {string} who - The file the rule set denies.
 * @param {string|string[]} [answer] - What the route gives under the other rule sets.
 * @returns {Record<string, string|string[]>} The answers, by rule set key.
 */
const deniedBy = (who, answer = SECRET) => Object.fromEntries(RULE_SETS.map(({ key }) => [key, key === `${who}_denied` ? DENIED : answer]));

/**
 * What a route gives under every rule set: refused, as code of a file still loading has no `self`.
 * @returns {Record<string, string>} The answers, by rule set key.
 */
const refused = () => Object.fromEntries(RULE_SETS.map(({ key }) => [key, REFUSED]));

/**
 * What every route gives with `caller.provenance` off: the file's own jobs run as the file's module on both runtimes,
 * in both attributions and both modes, and handed-over code runs as the runner.
 * @type {Record<string, Record<string, string|string[]>>}
 */
const PROVENANCE_OFF = {
	viaTopLevel: refused(),
	viaTimer: deniedBy("beta"),
	viaTimerWho: deniedBy("beta", ["beta"]),
	viaTimerFile: deniedBy("beta"),
	viaEvalTimer: deniedBy("beta"),
	nested: deniedBy("gamma"),
	postLoadThen: deniedBy("beta"),
	postLoadAsyncFn: deniedBy("beta"),
	viaSup: deniedBy("sup"),
	viaDirect: deniedBy("sup"),
	viaDirectTop: deniedBy("sup"),
	viaHub: deniedBy("hub"),
	busAlpha: deniedBy("alpha"),
	busBeta: deniedBy("beta")
};

/**
 * What every route gives with `caller.provenance` on: what next gives today, by the runtime. The async timer's own
 * read past its first `await` is held beside `alpha` on the async runtime alone; a listener a file registered runs as
 * the file, and sup's job beside it; the function sup's timer queues as a microtask job of its own runs as its
 * definer, and sup beside it; the one sup's timer runs itself runs as its definer alone, as does the one hub's timer
 * queues (held beside neither, the bug the provenance-on rows record).
 * @param {string} runtime - The runtime the row builds its instance on.
 * @returns {Record<string, Record<string, string|string[]>>} What every route gives, by the rule set.
 */
const PROVENANCE_ON = (runtime) => ({
	viaTopLevel: refused(),
	viaTimer: deniedBy("beta"),
	viaTimerWho: deniedBy("beta", ["beta", "viaTimerWho"]),
	viaTimerFile: { ...deniedBy("beta"), alpha_denied: runtime === "async" ? DENIED : SECRET },
	// The eval'd timer's read is held to both of its standpoints on the async runtime: the code is the file's own (its
	// frames are eval'd ones the caller walk passes over), and the job runs in the load that started the module the
	// file waited on, so the definer and the runner each have to allow the read. On the live runtime it is held beside
	// the definer alone, as the handed-over code is.
	viaEvalTimer: runtime === "async" ? { ...deniedBy("beta"), alpha_denied: DENIED } : deniedBy("beta"),
	nested: deniedBy("gamma"),
	postLoadThen: deniedBy("beta"),
	postLoadAsyncFn: deniedBy("beta"),
	viaSup: deniedBy("plugin"),
	viaDirect: {
		beta_denied: SECRET,
		alpha_denied: SECRET,
		plugin_denied: DENIED,
		sup_denied: DENIED,
		hub_denied: SECRET,
		gamma_denied: SECRET,
		no_rules: SECRET
	},
	viaDirectTop: deniedBy("plugin"),
	viaHub: deniedBy("plugin"),
	busAlpha: {
		beta_denied: SECRET,
		alpha_denied: DENIED,
		plugin_denied: SECRET,
		sup_denied: DENIED,
		hub_denied: SECRET,
		gamma_denied: SECRET,
		no_rules: SECRET
	},
	busBeta: {
		beta_denied: DENIED,
		alpha_denied: SECRET,
		plugin_denied: SECRET,
		sup_denied: DENIED,
		hub_denied: SECRET,
		gamma_denied: SECRET,
		no_rules: SECRET
	}
});

/**
 * What every route gives, by the runtime and the setting of `caller.provenance`.
 * @param {string} runtime - The runtime the row builds its instance on.
 * @param {boolean} provenance - The setting of `caller.provenance`.
 * @returns {Record<string, Record<string, string|string[]>>} What every route gives, by the rule set.
 */
const EXPECTED = (runtime, provenance) => (provenance ? PROVENANCE_ON(runtime) : PROVENANCE_OFF);

/**
 * Build the fixture in one Node process of its own — one instance, one rule set — and read the vault from the top
 * level, the timer, the async timer, the load nested in beta's, the continuations and the handed-over jobs. The
 * handed-over code reaches the other file's timer through `globalThis`, so the process carries one instance alone.
 * @param {{attribution: string, provenance: boolean, mode: string, runtime: string, caller: string|null}} config - The config and rule set.
 * @returns {Record<string, string|string[]>} What each route gave.
 */
function runConfig({ attribution, provenance, mode, runtime, caller }) {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const keep = setInterval(() => {}, 1000);
		const rules = ${JSON.stringify(caller)} ? [{ caller: ${JSON.stringify(caller)}, target: "vault.**", effect: "deny" }, { caller: ${JSON.stringify(caller)} + ".**", target: "vault.**", effect: "deny" }] : [];
		const api = await slothlet({
			base: ${JSON.stringify(DIR)}, mode: ${JSON.stringify(mode)}, runtime: ${JSON.stringify(runtime)}, silent: true,
			permissions: { policy: "allow", rules, caller: { provenance: ${provenance}, attribution: ${JSON.stringify(attribution)} } }
		});
		await api.alpha.ping();
		await api.sup.ping();
		await api.hub.ping();
		const row = {};
		row.viaTopLevel = api.beta.viaTopLevel();
		row.viaTimer = await api.beta.viaTimer();
		row.viaTimerWho = await api.beta.viaTimerWho();
		row.viaTimerFile = await api.beta.viaTimerFile();
		row.viaEvalTimer = await api.beta.viaEvalTimer();
		row.nested = await api.gamma.viaTimer();
		const seen = await api.beta.releaseLater();
		row.postLoadThen = seen.then;
		row.postLoadAsyncFn = seen.asyncFn;
		row.viaSup = await api.plugin.viaSup();
		row.viaDirect = await api.plugin.viaDirect();
		row.viaDirectTop = await api.plugin.viaDirectTop();
		row.viaHub = await api.plugin.viaHub();
		const heard = await api.sup.fire();
		row.busAlpha = heard.alpha;
		row.busBeta = heard.beta;
		process.stdout.write("RESULT " + JSON.stringify(row) + "\\n");
		clearInterval(keep);
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 120000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe.each(MATRIX)("$name", (config) => {
	const { runtime, provenance } = config;
	it.each(RULE_SETS)("the reads at the file's top level run as the rule set says, $rules", ({ key, caller }) => {
		const expectedByRoute = EXPECTED(runtime, provenance);
		const row = runConfig({ ...config, caller });
		for (const route of ROUTES) expect(row[route]).toEqual(expectedByRoute[route][key]);
	});
});

/**
 * Run the root file and its mounted copy, pending together, in a Node process of its own, and read what each one's
 * timer job reads.
 * @param {"root"|"copy"} first - Which of the two is touched first.
 * @returns {{root: string, copy: string, pinned: number}} What each job's read gave, and how many jobs the load pin
 * made in another load's flow.
 */
function runPair(first) {
	const script = `
		import { registerHooks } from "node:module";
		// The gate hold.mjs waits on exists before any load starts, so the release never depends on when hold.mjs runs.
		let release;
		globalThis.__pairGate = { promise: new Promise((resolve) => (release = resolve)), release: () => release() };
		// Each copy of the file imports lib/mark.mjs right after hold.mjs. The resolve hook gives each copy its own instance
		// of mark.mjs, and an instance runs once its importer is attached to hold.mjs, which is still waiting on the gate.
		// A mark from a copy therefore means that copy is waiting on hold.mjs.
		const marks = new Set();
		let bothAttached;
		const attached = new Promise((resolve) => (bothAttached = resolve));
		globalThis.__pairMark = (url) => {
			marks.add(url);
			if (marks.size === 2) bothAttached();
		};
		registerHooks({
			resolve(specifier, context, next) {
				const result = next(specifier, context);
				if (result.url.endsWith("/lib/mark.mjs")) {
					return { ...result, url: result.url + "?from=" + encodeURIComponent(String(context.parentURL)) };
				}
				return result;
			}
		});
		const { slothlet } = await import("@cldmv/slothlet");
		const { asyncContextManager } = await import(${JSON.stringify(CONTEXT_ASYNC_URL)});
		const api = await slothlet({
			base: ${JSON.stringify(PAIR_DIR)},
			mode: "lazy",
			runtime: "async",
			silent: true,
			permissions: {
				policy: "allow",
				rules: [
					{ caller: "mirror", target: "vault.**", effect: "deny" },
					{ caller: "mirror.**", target: "vault.**", effect: "deny" }
				],
				caller: { provenance: false, attribution: "precise" }
			}
		});
		const first = ${JSON.stringify(first)};
		let rootJob;
		let copyJob;
		if (first === "root") rootJob = api.grp.beta.viaTimer();
		await api.slothlet.api.add("mirror", ${JSON.stringify(PAIR_DIR)});
		if (first === "copy") copyJob = api.mirror.grp.beta.viaTimer();
		if (first === "copy") rootJob = api.grp.beta.viaTimer();
		else copyJob = api.mirror.grp.beta.viaTimer();
		// Both loads wait on the one module only this process releases; release it once both loads are pending and
		// both copies have marked that they are waiting on it.
		await Promise.all([asyncContextManager.whenPendingLoads(2), attached]);
		globalThis.__pairGate.release();
		const keep = setInterval(() => {}, 1000);
		const row = { root: await rootJob, copy: await copyJob };
		row.pinned = asyncContextManager.pinnedJobs;
		process.stdout.write("RESULT " + JSON.stringify(row) + "\\n");
		clearInterval(keep);
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 120000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe("Permissions > the load pin and a file pending at the root and as a mounted copy", () => {
	it.each(["root", "copy"])("holds each file's own job to its own file whichever is touched first: %s first", (first) => {
		// Both loads wait on a module with a top-level `await` only the host releases, so one's top level runs in the
		// other's flow: the root file's job reads the vault, the copy (denied the vault) does not.
		const { pinned, ...row } = runPair(first);
		expect(row).toEqual({ root: SECRET, copy: DENIED });
		// The pin must have run: the answers alone also come out right when the second import attaches too late to nest.
		expect(pinned).toBeGreaterThan(0);
	});
});

describe("Permissions > the load pin reads only while another load is pending", () => {
	it("reads the stack for no job made while only the flow's own load is pending", () => {
		// The manager an instance runs, with the permission system on and `caller.provenance` off, and a load of its
		// own: a job made in the load's own flow (the load is the only one pending) reads the stack for nothing. A
		// file's own load cannot carry this row on a real instance: nothing made during a file's own evaluation asks
		// the pin where it was made (traced), so the gate could not be caught either way.
		const manager = new AsyncContextManager();
		manager.initialize("unit-2074-pin");
		const slothlet = {
			handlers: { permissionManager: { isEnabled: () => true } },
			config: { permissions: { caller: { provenance: false, attribution: "precise" } } },
			instanceID: () => "unit-2074-pin"
		};
		const loading = {
			[GENERATION_RECORD]: {},
			slothlet,
			instanceID: () => "unit-2074-pin",
			wrapper: () => null,
			record: () => null,
			filePath: "unit-2074.mjs",
			moduleID: null,
			reload: null
		};
		// The same load object twice: production makes a fresh object per load, so a real count there reads 1 per load.
		const readsBefore = manager.stackReads;
		let answer = "not run";
		manager.runModuleLoad(loading, () => {
			manager.runModuleLoad(loading, () => {
				answer = manager.loadPin(manager.als.getStore());
			});
		});
		expect(answer).toBeUndefined();
		expect(manager.stackReads - readsBefore).toBe(0);
	});
});
