/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-proxy-no-symbol-get.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:44:54+00:00 (1798091094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's print of a module's own Proxy node shows the plain Proxy's print (#2061).
 *
 * Printing the plain Proxy reads its target and handler directly and runs no trap, so the host's `util.inspect`
 * shows that print, followed by the members the node holds beside the Proxy — none of its traps, an array target and an
 * added module's node alike (#2084). A hook-bearing target's hook runs once and its answer is shown. A member read still
 * runs the `get` trap the plain read runs, and a module's ask takes the gated walk, which
 * asks the Proxy for its symbol (#2084). The trap record the Proxy keeps is the oracle, beside the printed
 * text. The rows run in eager/lazy × async/live × precise/fast and with permissions off.
 * @module tests/vitests/suites/unified-wrapper/inspect-proxy-no-symbol-get
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_2061_proxy_inspect");
const ADDED = resolve("api_tests/api_test_2061_proxy_inspect_added");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
const OFF_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, attribution: "off" })));

/** The plain twin of the fixture's Proxy: the same traps over a fresh target, keeping its own record. */
function makeTwin() {
	const seen = [];
	const proxy = new Proxy(
		{ a: 1 },
		{
			get(t, k, r) {
				seen.push(`get:${String(k)}`);
				return Reflect.get(t, k, r);
			},
			has(t, k) {
				seen.push(`has:${String(k)}`);
				return Reflect.has(t, k);
			},
			ownKeys() {
				seen.push("ownKeys");
				return Reflect.ownKeys({ a: 1 });
			},
			getOwnPropertyDescriptor(t, k) {
				seen.push(`gopd:${String(k)}`);
				return Reflect.getOwnPropertyDescriptor(t, k);
			}
		}
	);
	return { seen, proxy };
}

/** The plain twin of the fixture's hook-bearing Proxy: the hook counts its runs on the twin's own record. */
function makeHookTwin() {
	const seen = [];
	const proxy = new Proxy(
		{
			a: 1,
			[util.inspect.custom]() {
				seen.push("hook");
				return "HOOKED";
			}
		},
		{
			get(t, k, r) {
				seen.push(`get:${String(k)}`);
				return Reflect.get(t, k, r);
			},
			has(t, k) {
				seen.push(`has:${String(k)}`);
				return Reflect.has(t, k);
			},
			ownKeys(t) {
				seen.push("ownKeys");
				return Reflect.ownKeys(t);
			},
			getOwnPropertyDescriptor(t, k) {
				seen.push(`gopd:${String(k)}`);
				return Reflect.getOwnPropertyDescriptor(t, k);
			},
			getPrototypeOf(t) {
				seen.push("getPrototypeOf");
				return Reflect.getPrototypeOf(t);
			}
		}
	);
	return { seen, proxy };
}

/** The plain twin of the fixture's Proxy over an array: the same traps over a fresh array. */
function makeArrTwin() {
	const seen = [];
	const proxy = new Proxy([1, 2, { c: 3 }], {
		get(t, k, r) {
			seen.push(`get:${String(k)}`);
			return Reflect.get(t, k, r);
		},
		has(t, k) {
			seen.push(`has:${String(k)}`);
			return Reflect.has(t, k);
		},
		ownKeys(t) {
			seen.push("ownKeys");
			return Reflect.ownKeys(t);
		},
		getOwnPropertyDescriptor(t, k) {
			seen.push(`gopd:${String(k)}`);
			return Reflect.getOwnPropertyDescriptor(t, k);
		},
		getPrototypeOf(t) {
			seen.push("getPrototypeOf");
			return Reflect.getPrototypeOf(t);
		}
	});
	return { seen, proxy };
}

/** The plain twin of the added module's Proxy: the same traps over a fresh target holding a method of its own. */
function makeVaultTwin() {
	const seen = [];
	const proxy = new Proxy(
		{
			a: 1,
			b: { c: 2 },
			fn() {
				return "FN";
			}
		},
		{
			get(t, k, r) {
				seen.push(`get:${String(k)}`);
				return Reflect.get(t, k, r);
			},
			has(t, k) {
				seen.push(`has:${String(k)}`);
				return Reflect.has(t, k);
			},
			ownKeys(t) {
				seen.push("ownKeys");
				return Reflect.ownKeys(t);
			},
			getOwnPropertyDescriptor(t, k) {
				seen.push(`gopd:${String(k)}`);
				return Reflect.getOwnPropertyDescriptor(t, k);
			},
			getPrototypeOf(t) {
				seen.push("getPrototypeOf");
				return Reflect.getPrototypeOf(t);
			}
		}
	);
	return { seen, proxy };
}

/** The host's print of a node whose Proxy has `log` beside it: the plain Proxy's print, then the node's other member. */
const withLog = (text, log) => `${text} ${util.inspect({ log: [...log] })}`;

describe.each(CONFIGS.concat(OFF_CONFIGS))(
	"printing a module's own Proxy node — the host's ask and a module's (#2061) — $mode/$runtime/$attribution",
	({ mode, runtime, attribution }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true };
		if (attribution !== "off") options.permissions = { policy: "allow", caller: { attribution }, rules: [] };
		const label = attribution;
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's print shows what the plain Proxy shows and runs none of its traps", async () => {
			api = await slothlet(options);
			const { proxy } = makeTwin();
			const nodeLog = api.px.log;
			const start = nodeLog.length;
			const text = util.inspect(api.px);
			expect(text, `print (${label})`).toBe(withLog(util.inspect(proxy), nodeLog));
			expect(nodeLog.slice(start), `traps during the print (${label})`).toEqual([]);
		});

		it("a member read still runs the get trap, as the plain read does", async () => {
			api = await slothlet(options);
			const { seen, proxy } = makeTwin();
			const nodeLog = api.px.log;
			const start = nodeLog.length;
			expect(api.px.a, `member read (${label})`).toBe(proxy.a);
			expect(nodeLog.slice(start), `traps during the read (${label})`).toEqual(seen);
			expect(seen).toEqual(["get:a"]);
		});

		it("the host's print of a hook-bearing target runs the hook once and shows what it answers", async () => {
			api = await slothlet(options);
			const { seen, proxy } = makeHookTwin();
			expect(util.inspect(proxy), `the plain hook print (${label})`).toBe("HOOKED");
			const nodeLog = api.pxhook.log;
			const start = nodeLog.length;
			expect(util.inspect(api.pxhook), `hook print (${label})`).toBe("HOOKED");
			const hookRuns = (list) => list.filter((entry) => entry === "hook");
			expect(hookRuns(nodeLog.slice(start)), `hook runs during the print (${label})`).toEqual(hookRuns(seen));
			expect(hookRuns(seen), `the plain hook's runs (${label})`).toEqual(["hook"]);
		});

		it("the host's print of an array target shows the plain Proxy's print and runs none of its traps", async () => {
			api = await slothlet(options);
			const { proxy } = makeArrTwin();
			const nodeLog = api.pxarr.log;
			const start = nodeLog.length;
			expect(util.inspect(api.pxarr), `host array print (${label})`).toBe(withLog(util.inspect(proxy), nodeLog));
			expect(nodeLog.slice(start), `host array print traps (${label})`).toEqual([]);
		});

		it("the host's print of an added module's own Proxy node shows the plain Proxy's form and runs none of its traps (#2084)", async () => {
			api = await slothlet(options);
			const { proxy } = makeVaultTwin();
			await api.slothlet.api.add("vault", ADDED, { id: "vault" });
			void api.vault.px; // loads the added module where the run is lazy, so the print's record is the print's own
			const traps = (globalThis.__pxAddedTraps ??= []);
			const start = traps.length;
			const text = util.inspect(api.vault.px);
			expect(text, `added print (${label})`).toBe(util.inspect(proxy));
			expect(traps.slice(start), `added print traps (${label})`).toEqual([]);
		});

		it("the print stays inside a run, as the plain Proxy's does", async () => {
			api = await slothlet(options);
			const { proxy } = makeTwin();
			const nodeLog = api.px.log;
			const start = nodeLog.length;
			const text = await api.slothlet.context.run({}, () => util.inspect(api.px));
			expect(text, `print in a run (${label})`).toBe(withLog(util.inspect(proxy), nodeLog));
			expect(nodeLog.slice(start), `traps during the print in a run (${label})`).toEqual([]);
		});

		it("a module's print runs the walk and asks the Proxy for its symbol (#2084)", async () => {
			api = await slothlet(options);
			const shown = await api.reader.showModule();
			expect(shown.text, `module print (${label})`).toContain("a: 1");
			expect(shown.log, `module print asks the symbol (${label})`).toContain("get:Symbol(nodejs.util.inspect.custom)");
		});
	}
);

describe("a module's print of a node whose member the rules refuse is shown the walk without it (#2084)", () => {
	const DENY_A = { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "px.a", effect: "deny" }] };
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("a module refused the member is shown the print without it", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "live", silent: true, permissions: DENY_A });
		const shown = await api.reader.showModule();
		expect(shown.text).not.toContain("a: 1");
	});
});
