/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/call-promise-handled-cases.test.vitest.mjs
 *	@Date: 2026-11-30T22:11:53-08:00 (1796105513)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:02:17-08:00 (1796112137)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call's rejected promise is reported exactly as plain JavaScript reports the file's own promise (#745).
 *
 * @description
 * In plain JavaScript the file that makes a promise, every caller and every layer in between hold one promise: a
 * handler any of them attaches makes it handled, and a rejection nobody handles is reported once. Each case here runs
 * twice: through slothlet, and against a plain twin of the same files (the file imported as it is, `self` replaced by
 * the twin, a `run()` replaced by a plain `async` wrapper, no hooks). The counts of `unhandledRejection` and
 * `rejectionHandled` events through slothlet have to equal the twin's, in every mode: eager and lazy, async and live
 * runtime, the permission system off and on with `caller.attribution` "precise" and "fast", on hooked paths (whose
 * error and always hooks still run once), inside runs, and for a call that waits on a permission principal. An around
 * hook is a function wrapping the call, so its twin wraps the twin's `source` functions with the same hook as a plain
 * function (an `async` hook hands the caller its own promise, as it does in plain JavaScript).
 *
 * Every case of a config runs in one Node process, one after the other, each given time for Node to report before the
 * next begins.
 * @module tests/vitests/suites/context/call-promise-handled-cases
 */

import { describe, it, expect, beforeAll } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURE = path.resolve(ROOT, "api_tests/api_test_handled_promise_cases");
const BASE = path.join(FIXTURE, "api");

/**
 * The cases every config runs. `body` runs with `api`, `run` (a run of the instance, or the twin's plain `async`
 * wrapper) and `wait` in scope. `permissionsOff` marks a case that only runs with the permission system off (it builds
 * code from strings, which the permission system refuses module code by default).
 */
const CASES = [
	{ name: "the file handles it before returning", body: "api.source.handledEarly();" },
	{ name: "the file handled it at its top level", body: "api.source.handledAtTop();" },
	{ name: "the file handled it in an earlier call", body: "api.source.handledByEarlierCall(); api.source.handledByEarlierCall();" },
	{ name: "the file handles it in a later microtask", body: "api.source.handledLater();" },
	{ name: "the file handles it after it was reported", body: "api.source.handledAfterReport();" },
	{ name: "the file awaits it", body: "api.source.awaitedByFile();" },
	{ name: "the file handles it through Promise.all", body: "api.source.handledByAll();" },
	{ name: "the file's then() leaves its own derived promise to report", body: "api.source.thenOnly();" },
	{ name: "nobody handles it", body: "api.source.unhandled();" },
	{ name: "the host catches it", body: "api.source.unhandled().catch(() => {});" },
	{ name: "the host awaits it", body: "try { await api.source.unhandled(); } catch {}" },
	{ name: "the host handles it after it was reported", body: "const q = api.source.unhandled(); setTimeout(() => q.catch(() => {}), 20);" },
	{ name: "two calls share one promise nobody handles", body: "api.source.shared('a'); api.source.shared('a');" },
	{ name: "two calls share one promise, one caller handles it", body: "api.source.shared('b').catch(() => {}); api.source.shared('b');" },
	{ name: "two calls share one promise the file handled", body: "api.source.sharedHandled(); api.source.sharedHandled();" },
	{ name: "an async leaf returns a promise it handled", body: "api.source.asyncHandled();" },
	{ name: "a promise of a Promise subclass nobody handles", body: "api.source.subclassUnhandled();" },
	{ name: "a promise of a Promise subclass the file handled", body: "api.source.subclassHandled();", gap: "subclass" },
	{ name: "a promise of another realm the file handled there", body: "api.source.vmHandled();", permissionsOff: true },
	{ name: "a handled promise inside returned data, dropped by the host", body: "void api.source.handledInData().promise;" },
	{ name: "a fulfilled promise, dropped", body: "api.source.fulfilled();" },
	{ name: "another file returns a promise its file handled", body: "api.chain.returnsHandled();" },
	{ name: "another file returns a promise nobody handled", body: "api.chain.returnsUnhandled();" },
	{ name: "another file handles the call's promise and returns it", body: "api.chain.handlesThenReturns();" },
	{ name: "another file catches the call's promise", body: "api.chain.catches();" },
	{ name: "another file awaits the call's promise", body: "await api.chain.awaits();" },
	{ name: "another file drops a promise its file handled", body: "api.chain.dropsHandled();" },
	{ name: "another file drops a promise nobody handled", body: "api.chain.dropsUnhandled();" },
	{ name: "another file drops a handled promise from a file not loaded yet", body: "api.chain.dropsFreshHandled();" },
	{ name: "another file drops an unhandled promise from a file not loaded yet", body: "api.chain.dropsFreshUnhandled();" },
	{ name: "another file drops a handled promise read out of returned data", body: "api.chain.dropsHandledInData();" },
	{ name: "another file drops an unhandled promise read out of returned data", body: "api.chain.dropsUnhandledInData();" },
	{ name: "a file whose default export is the leaf, handled", body: "api.callable();" },
	{ name: "a file whose default export is the leaf, unhandled", body: "api.callable(false);" },
	{ name: "a file exporting an object with a default function, handled", body: "api.boxed('handled');" },
	{ name: "a run whose dropped promise is the callback's handled call", body: "run(() => api.source.handledEarly());" },
	{ name: "a call dropped inside a run, its file handled it", body: "await run(async () => { api.source.handledEarly(); });" },
	{ name: "a call dropped inside a run, nobody handled it", body: "await run(async () => { api.source.unhandled(); });" },
	{ name: "a call caught inside a run", body: "await run(async () => { api.source.unhandled().catch(() => {}); });" }
];

/** The hook setups, each run in its own processes, with the cases they apply to. */
const HOOKED_CASES = [
	{ name: "the file handles it before returning", body: "api.source.handledEarly();" },
	{ name: "nobody handles it", body: "api.source.unhandled();" },
	{ name: "the host catches it", body: "api.source.unhandled().catch(() => {});" },
	{ name: "another file drops a promise its file handled", body: "api.chain.dropsHandled();" },
	{ name: "another file drops a promise nobody handled", body: "api.chain.dropsUnhandled();" },
	{ name: "an async leaf returns a promise it handled", body: "api.source.asyncHandled();" }
];

/**
 * The plain twin of each around hook: a function wrapping a `source` function with the hook, `next` calling it.
 * Before and after hooks have none: the twin runs without them.
 */
const TWIN_AROUND = {
	"a synchronous around hook": "(fn) => (...args) => (({ next }) => next())({ next: () => fn(...args) })",
	"an async around hook": "(fn) => (...args) => (async ({ next }) => next())({ next: () => fn(...args) })"
};

const HOOKS = {
	"a synchronous after hook": `api.slothlet.hook.on("source.*:after", () => {});`,
	"an async before hook (promoted)": `api.slothlet.hook.on("source.*:before", async () => {});`,
	"an async after hook (promoted)": `api.slothlet.hook.on("source.*:after", async () => {});`,
	"a synchronous around hook": `api.slothlet.hook.on("source.*:around", ({ next }) => next());`,
	"an async around hook": `api.slothlet.hook.on("source.*:around", async ({ next }) => next());`
};

/** Cases a call waiting on a permission principal (#459) runs. */
const GATED_CASES = [
	{ name: "another file drops a promise its file handled", body: "api.chain.dropsHandled();" },
	{ name: "another file drops a promise nobody handled", body: "api.chain.dropsUnhandled();" },
	{ name: "another file returns a promise its file handled", body: "api.chain.returnsHandled();" },
	{ name: "another file returns a promise nobody handled", body: "api.chain.returnsUnhandled();" },
	{ name: "another file catches the call's promise", body: "api.chain.catches();" }
];

/**
 * The script a child process runs: builds the api (slothlet's, or the plain twin), runs each case and prints one line
 * of counts per case.
 * @param {object|null} config - The slothlet config without `base`, or null for the plain twin.
 * @param {Array<{name: string, body: string}>} cases - The cases.
 * @param {string} [setup=""] - Statements run once the api is built (hook registrations).
 * @param {string|null} [around=null] - For the twin: the source of a function wrapping each `source` function, the
 *   twin of an around hook (see {@link TWIN_AROUND}).
 * @returns {string} The script.
 */
function script(config, cases, setup = "", around = null) {
	const build =
		config === null
			? `
		const load = (file) => import(${JSON.stringify(pathToFileURL(BASE).href)} + "/" + file + ".mjs");
		const { chainOf } = await import(${JSON.stringify(pathToFileURL(path.join(FIXTURE, "lib/cases.mjs")).href)});
		const api = { source: await load("source"), fresh: await load("fresh"), callable: (await load("callable/reject-once")).default };
		${
			around === null
				? ""
				: `const wrap = ${around};
		api.source = Object.fromEntries(Object.entries(api.source).map(([key, value]) => [key, typeof value === "function" ? wrap(value) : value]));`
		}
		const boxed = (await load("boxed/boxed")).default;
		api.boxed = (...args) => boxed.default(...args);
		api.chain = chainOf(api);
		const run = async (fn) => await fn();`
			: `
		const { default: slothlet } = await import("@cldmv/slothlet");
		const api = await slothlet({ ...${JSON.stringify(config)}, base: ${JSON.stringify(BASE)}, silent: true });
		const run = (fn) => api.slothlet.context.run({}, fn);`;
	return `
		let current = null;
		const counts = {};
		process.on("unhandledRejection", () => { counts[current].unhandled++; });
		process.on("rejectionHandled", () => { counts[current].rejectionHandled++; });
		globalThis.__hookCalls = { error: 0, always: 0 };
		${build}
		const wait = async () => {
			await new Promise((resolve) => setTimeout(resolve, 60));
			await new Promise((resolve) => setImmediate(resolve));
		};
		${setup}
		const cases = ${JSON.stringify(cases)};
		for (const { name, body } of cases) {
			current = name;
			counts[name] = { unhandled: 0, rejectionHandled: 0 };
			globalThis.__hookCalls.error = 0;
			globalThis.__hookCalls.always = 0;
			try {
				await new Function("api", "run", "wait", "return (async () => { " + body + " })()")(api, run, wait);
			} catch (error) {
				counts[name].threw = String(error?.message ?? error);
			}
			await wait();
			counts[name].error = globalThis.__hookCalls.error;
			counts[name].always = globalThis.__hookCalls.always;
		}
		current = "__end";
		counts.__end = { unhandled: 0, rejectionHandled: 0 };
		process.stdout.write("COUNTS " + JSON.stringify(counts) + "\\n");
		if (api.slothlet) await api.slothlet.shutdown();
	`;
}

/**
 * Run a script in its own Node process and read the counts it prints.
 * @param {string} source - The script.
 * @returns {Record<string, {unhandled: number, rejectionHandled: number, error: number, always: number, threw?: string}>}
 *   The counts per case.
 */
function runCounts(source) {
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", source], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("COUNTS "));
	if (!line) throw new Error(`no counts (status ${child.status}): ${String(child.stderr).slice(0, 4000)}`);
	return JSON.parse(line.slice("COUNTS ".length));
}

/** The plain twin's counts of every case. */
let twin;
beforeAll(() => {
	const byName = new Map();
	for (const entry of [...CASES, ...HOOKED_CASES, ...GATED_CASES]) byName.set(entry.name, entry);
	twin = runCounts(script(null, [...byName.values()]));
}, 240000);

const PERMISSIONS = {
	off: null,
	precise: { policy: "allow" },
	fast: { policy: "allow", caller: { attribution: "fast" } }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, permissions });

/**
 * The slothlet config of a matrix entry.
 * @param {{mode: string, runtime: string, permissions: string}} settings - The entry.
 * @param {object} [extra] - More config.
 * @returns {object} The config.
 */
function configOf(settings, extra = {}) {
	const permissions = PERMISSIONS[settings.permissions];
	return { mode: settings.mode, runtime: settings.runtime, ...(permissions ? { permissions } : {}), ...extra };
}

/**
 * What the twin reports for a case, adjusted for a gap the docs name: a handler the file attaches to a promise of its
 * own `Promise` subclass is not seen on the async runtime (the engine's promise hook is told of no reaction to such a
 * promise, and that runtime has no `then` patch), so the call's promise is reported although plain JavaScript would not
 * report it. See docs/CONTEXT-PROPAGATION.md, "A call's promise".
 * @param {object} entry - The case.
 * @param {string} runtime - The runtime.
 * @returns {{unhandled: number, rejectionHandled: number}} The expected counts.
 */
function expectedOf(entry, runtime) {
	const plain = twin[entry.name];
	if (entry.gap === "subclass" && runtime === "async") return { unhandled: plain.unhandled + 1, rejectionHandled: plain.rejectionHandled };
	return { unhandled: plain.unhandled, rejectionHandled: plain.rejectionHandled };
}

describe("the plain twin", () => {
	it("reports what plain JavaScript reports", () => {
		expect(twin["nobody handles it"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
		expect(twin["the file handles it before returning"]).toMatchObject({ unhandled: 0, rejectionHandled: 0 });
		expect(twin["the file handles it after it was reported"]).toMatchObject({ unhandled: 1, rejectionHandled: 1 });
		expect(twin["two calls share one promise nobody handles"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
		expect(twin["a run whose dropped promise is the callback's handled call"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
		expect(twin["an async leaf returns a promise it handled"]).toMatchObject({ unhandled: 1, rejectionHandled: 0 });
	});
});

describe.each(CONFIGS)("a call's promise > $mode $runtime permissions:$permissions", (settings) => {
	let counts;
	beforeAll(() => {
		const cases = CASES.filter((entry) => !entry.permissionsOff || settings.permissions === "off");
		counts = runCounts(script(configOf(settings), cases));
	}, 240000);

	for (const entry of CASES) {
		it.skipIf(entry.permissionsOff && settings.permissions !== "off")(`${entry.name}: reported as plain JavaScript reports it`, () => {
			expect(counts[entry.name].threw).toBeUndefined();
			expect({ unhandled: counts[entry.name].unhandled, rejectionHandled: counts[entry.name].rejectionHandled }).toEqual(
				expectedOf(entry, settings.runtime)
			);
		});
	}
});

describe.each(
	["async", "live"].flatMap((runtime) => [
		...Object.keys(HOOKS).map((hook) => ({ runtime, hook, suppress: false })),
		{ runtime, hook: "a synchronous after hook", suppress: true }
	])
)("a call's promise on a hooked path > $runtime, $hook, suppress:$suppress", ({ runtime, hook, suppress }) => {
	let counts;
	let plainOf = (entry) => expectedOf(entry, runtime);
	beforeAll(() => {
		if (hook in TWIN_AROUND) {
			const hookTwin = runCounts(script(null, HOOKED_CASES, "", TWIN_AROUND[hook]));
			plainOf = (entry) => ({ unhandled: hookTwin[entry.name].unhandled, rejectionHandled: hookTwin[entry.name].rejectionHandled });
		}
		const setup = `
			api.slothlet.hook.on("source.*:error", () => { globalThis.__hookCalls.error++; });
			api.slothlet.hook.on("source.*:always", () => { globalThis.__hookCalls.always++; });
			${HOOKS[hook]}
		`;
		const config = configOf(
			{ mode: "eager", runtime, permissions: "precise" },
			{ hook: suppress ? { enabled: true, errors: "suppress" } : { enabled: true } }
		);
		counts = runCounts(script(config, HOOKED_CASES, setup));
	}, 240000);

	for (const entry of HOOKED_CASES) {
		it(`${entry.name}: reported as plain JavaScript reports it, error and always hooks run once`, () => {
			expect(counts[entry.name].threw).toBeUndefined();
			const plain = plainOf(entry);
			// With errors suppressed the call settles with undefined: nothing rejects.
			expect(counts[entry.name].unhandled).toBe(suppress ? 0 : plain.unhandled);
			expect(counts[entry.name].rejectionHandled).toBe(suppress ? 0 : plain.rejectionHandled);
			expect(counts[entry.name].always).toBe(1);
			expect(counts[entry.name].error).toBe(1);
		});
	}
});

describe.each(["async", "live"])("a call that waits on a permission principal > %s", (runtime) => {
	let counts;
	beforeAll(() => {
		const setup = `
			api.slothlet.permissions.principal.register("gate", { key: () => "k", resolve: async () => ({ ok: true }), ttl: 1 });
		`;
		const permissions = {
			policy: "allow",
			rules: [{ caller: "chain.**", target: "source.**", effect: "allow", requires: ["gate"] }]
		};
		const config = { mode: "eager", runtime, permissions };
		counts = runCounts(script(config, GATED_CASES, setup));
	}, 240000);

	for (const entry of GATED_CASES) {
		it(`${entry.name}: reported as plain JavaScript reports it`, () => {
			expect(counts[entry.name].threw).toBeUndefined();
			expect({ unhandled: counts[entry.name].unhandled, rejectionHandled: counts[entry.name].rejectionHandled }).toEqual(
				expectedOf(entry, runtime)
			);
		});
	}
});
