/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-load-ambiguous.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *		@Last modified time: 2026-12-06T22:08:22-08:00 (1796623702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A listener a shared helper registers at its own top level, while the loads of two api files of the
 * instance are pending at once, runs as the module whose load evaluated the helper (#1175).
 *
 * @description
 * Fixture `api_test_live_load_ambiguous`: the helper `lib/shared.mjs` is shared — `api/a.mjs` and `api/b.mjs` both
 * import it — and a's load starts first, so a's import reaches the helper first and the helper's single evaluation
 * runs in a's load. The helper awaits before it registers, so b's load, started right after a's, is pending when it
 * does: two loads of the instance are pending while the helper's top level registers. What the helper's top level
 * makes while it loads is pinned to the load that evaluated it (docs/CONTEXT-PROPAGATION.md, "Timers and queues a
 * file starts while it loads") — the first import that reached it, which the import graph records as its first
 * importer — so the listener runs as `a`'s module on both runtimes: reading `probe.get()` is allowed to `a` and
 * denied to everyone else, and the listener reads it when the host fires the helper's bus. On next before the fix
 * the live runtime could not tell which pending load owned the registration and the load failed, and the async
 * runtime resolved the listener's caller at emit time, refusing the read.
 *
 * The same fixture also drives the same-file-loaded-twice shape: a lazy instance whose run mounts a tree of its own,
 * and the host cold-writes to a lazy node nothing has loaded inside that run. The write loads the node through the
 * run's tree and the instance's own at once, so two loads of the one file are pending while the node's file
 * (`cfg.mjs`, which imports the helper `lib/h2.mjs`, and only it does) evaluates and the helper's top level
 * registers. There the assertions stay owner-free: both pending loads are of the one file, so the registering code's
 * module is the file's own whoever the walk answers — what matters is that the load finishes (no MODULE_IMPORT_FAILED),
 * both files' leaves are callable, and the listener's read is attributed, never lost.
 *
 * @module tests/vitests/suites/context/live-load-ambiguous
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_live_load_ambiguous/api");
const SECRET = "SECRET";
const EXTRA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_live_load_ambiguous/extra");
// The double-load shape: a lazy instance whose run mounts a tree of its own, and the host cold-writes to a lazy
// node nothing has loaded inside that run. The write loads the node through the run's tree and the instance's own
// at once, so two loads of the one file are pending while the node's file (cfg.mjs, which imports the helper)
// evaluates and the helper's top level registers.
const COLD_WRITES = {
	setMember: ["self.cfg.cfg.n = 2", ["n"]],
	setNested: ["self.cfg.cfg.nested.a = 2", ["nested", "a"]]
};
// The plain-JS twin of the file's own values after the write: the expected answers.
const COLD_TWIN = { n: 2, nested: { a: 2 } };

/**
 * Run `src` as the host's code with `api` in scope.
 * @param {object} api - The api.
 * @param {string} src - The expression.
 * @returns {*} Its value.
 */
function asHost(api, src) {
	return new Function("self", `return (${src});`)(api);
}

/**
 * Read a member path off an object.
 * @param {object} value - The object.
 * @param {string[]} keys - The path.
 * @returns {*} What it holds there.
 */
function at(value, keys) {
	let one = value;
	for (const key of keys) one = one[key];
	return one;
}

describe.each([
	{ runtime: "async", mode: "eager" },
	{ runtime: "async", mode: "lazy" },
	{ runtime: "live", mode: "eager" },
	{ runtime: "live", mode: "lazy" }
])("a helper's top-level listener with two loads pending > $runtime > $mode", ({ runtime, mode }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});

	// The listener's identity is the load that evaluated the helper (a's import reaches it first): it runs with
	// that load's module as its caller, never as whoever emits. The helper's code is still held to every api file
	// importing it (docs/PERMISSIONS.md, "A helper file's code"), so the read is allowed only where both a's and
	// b's rules allow it — an intersection, which only narrows.
	const rules = (allowB) => [
		{ caller: "a", target: "probe.**", effect: "allow" },
		...(allowB ? [{ caller: "b", target: "probe.**", effect: "allow" }] : []),
		{ caller: "**", target: "probe.**", effect: "deny" }
	];

	it("a read both importers allow runs, as the evaluating load's module", async () => {
		api = await slothlet({
			base: DIR,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: rules(true) }
		});
		// a's load starts first, b's right after, and both finish: no MODULE_IMPORT_FAILED from the registration.
		const pings = [api.a.ping(), api.b.ping()];
		expect(await Promise.all(pings)).toEqual(["pong", "pong"]);
		await api.a.fire();
		expect(await api.a.lastRead()).toBe(SECRET);
	});

	it("a read only a allows runs when a leaf's code fired the bus, the helper's code running as that leaf", async () => {
		api = await slothlet({
			base: DIR,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: rules(false) }
		});
		const pings = [api.a.ping(), api.b.ping()];
		expect(await Promise.all(pings)).toEqual(["pong", "pong"]);
		await api.a.fire();
		// a.fire's frame is below the listener: the helper's code runs as that leaf ("A helper file's code",
		// called by a leaf's code), held to a alone — the caller is a's module, never whoever emitted.
		expect(await api.a.lastRead()).toBe(SECRET);
	});

	// The further-out callers are named by their leaves (b's leaf called a's), so these rules name the module
	// and everything under it, as a rule set covering a module's files does.
	const rulesLeaf = (allowB) => [
		{ caller: "a", target: "probe.**", effect: "allow" },
		{ caller: "a.**", target: "probe.**", effect: "allow" },
		...(allowB
			? [
					{ caller: "b", target: "probe.**", effect: "allow" },
					{ caller: "b.**", target: "probe.**", effect: "allow" }
				]
			: []),
		{ caller: "**", target: "probe.**", effect: "deny" }
	];

	it("a leaf of b calling a leaf of a, which fires the bus, holds the listener to b as well", async () => {
		api = await slothlet({
			base: DIR,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: rulesLeaf(false) }
		});
		const pings = [api.a.ping(), api.b.ping()];
		expect(await Promise.all(pings)).toEqual(["pong", "pong"]);
		// b's code is further out on the stack: it called a's leaf, which fired the bus. The listener's read
		// runs as a's module and is held to b as well, and b is not allowed it.
		expect(await api.b.fireThroughA()).toMatch(/^refused:PERMISSION_DENIED:/);
	});

	it("a leaf of b calling a leaf of a, which fires the bus, reads where both allow", async () => {
		api = await slothlet({
			base: DIR,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: rulesLeaf(true) }
		});
		const pings = [api.a.ping(), api.b.ping()];
		expect(await Promise.all(pings)).toEqual(["pong", "pong"]);
		expect(await api.b.fireThroughA()).toBe(SECRET);
	});

	it("a read only a allows is refused when the host emits, the helper held to every importer", async () => {
		api = await slothlet({
			base: DIR,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: rules(false) }
		});
		const pings = [api.a.ping(), api.b.ping()];
		expect(await Promise.all(pings)).toEqual(["pong", "pong"]);
		// The host emits on the helper's bus: no leaf's code is below the listener, so nothing says which
		// importing api file handed it out — the every-importer hold refuses the read, b not allowed.
		api.a.bus.emit("tick");
		expect(await api.a.lastRead()).toMatch(/^refused:PERMISSION_DENIED:/);
	});
});

// Lazy must equal eager once a node is loaded (#1182): an eager tree indexes every node it builds at its file the
// moment it is built, a lazy tree builds its nodes before their file's value and indexes them when the file is
// known. Once the lazy tree has loaded, every node's index record — the file it is indexed at and the module that
// built it — reads exactly what the eager tree's does.
describe("a lazy tree's index equals an eager tree's > live", () => {
	const PATHS = [
		"a",
		"a.ping",
		"a.fire",
		"a.lastRead",
		"b",
		"b.ping",
		"probe",
		"probe.get",
		"cfg",
		"cfg.cfg",
		"cfg.cfg.n",
		"cfg.cfg.nested",
		"cfg.cfg.nested.a",
		"cfg.raw",
		"cfg.fire",
		"cfg.lastRead"
	];

	/**
	 * What the instance's index reports for every node of the fixture.
	 * @param {object} api - The api.
	 * @returns {object} One `{ file, module, path, type }` per api path.
	 */
	function indexOf(api) {
		return Object.fromEntries(
			PATHS.map((one) => {
				const report = api.slothlet.node(one);
				return [one, report ? { file: report.file, module: report.module, path: report.path, type: report.type } : null];
			})
		);
	}

	it("every node's file and module read the same once the lazy tree has loaded", async () => {
		const eagerApi = await slothlet({ base: DIR, mode: "eager", runtime: "live", silent: true });
		const lazyApi = await slothlet({ base: DIR, mode: "lazy", runtime: "live", silent: true });
		// Fully materialize the lazy tree: every leaf called, every value read.
		await Promise.all([lazyApi.a.ping(), lazyApi.b.ping(), lazyApi.probe.get(), lazyApi.cfg.raw(), lazyApi.a.fire(), lazyApi.cfg.fire()]);
		await lazyApi.a.lastRead();
		await lazyApi.cfg.lastRead();
		expect(indexOf(lazyApi)).toEqual(indexOf(eagerApi));
		await eagerApi.shutdown();
		await lazyApi.shutdown();
	});
});

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a cold write while two loads of one file are pending > $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown();
			api = null;
		});

		it.each(Object.entries(COLD_WRITES))(
			"%s loads the file and its helper, and both files' leaves are callable",
			async (name, [write, keys]) => {
				api = await slothlet({
					base: DIR,
					mode: "lazy",
					runtime,
					silent: true,
					permissions: {
						mode: "on",
						policy: "allow",
						rules: [
							{ caller: "cfg", target: "probe.**", effect: "allow" },
							{ caller: "**", target: "probe.**", effect: "deny" }
						]
					}
				});
				// The write inside the run starts the node's load through the run's tree and the instance's own
				// at once, and the node's file imports the helper, whose top level registers while both loads
				// are pending. The read goes through the file's own leaf, as the original suite reads through
				// its writer's: a sync read of a node still loading answers with its loading stand-in.
				const seen = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					asHost(api, write);
					return at(await api.cfg.raw(), keys);
				});
				// The plain-JS answer: the write reaches the instance.
				expect(seen).toEqual(at(COLD_TWIN, keys));
				// Both files' leaves callable after the run: the load finished, nothing was refused as lost.
				expect(await api.a.ping()).toBe("pong");
				expect(await api.b.ping()).toBe("pong");
				// The listener the helper registered at its top level runs when the bus is fired, and its read
				// is attributed to a module — the file's own, or one refused — never lost: the load did not fail.
				await api.cfg.fire();
				expect(await api.cfg.lastRead()).not.toBe(undefined);
			}
		);
	}
);
