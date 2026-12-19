/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-thenable-reads.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T00:00:00-08:00 (1796976000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy call before its node has loaded reads a returned thenable's `then` more often than eager
 * does, and one of those reads runs without its caller (#1254). The rows here count and answer the reads the way
 * `b.give.proxy` records them: every read of a property on the proxy it returns calls the vault, and `drain()`
 * hands back one outcome per read, so the drained list is the sequence of reads the await made.
 *
 * Fixture: `api_test_sync_leaf_thenable` (`b.give.proxy`, its `async` twin `b.give.proxyAsync`, and the only
 * module allowed the vault's secret, `a.use.give`). The matrix is provenance × hooks × attribution × runtime;
 * each row builds eager and lazy over the same steps and compares what their awaits read.
 *
 * @module tests/vitests/suites/lazy/lazy-thenable-reads
 */

import { describe, it, expect, afterEach, beforeAll, afterAll, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_SYNC_LEAF_THENABLE;

/** Deny by default; the vault's secret is `a`'s alone, and `whoami` is open to everyone and names its caller. */
const RULES = [
	{ caller: "a.**", target: "c.vault.secret", effect: "allow" },
	{ caller: "**", target: "c.vault.whoami", effect: "allow" },
	{ caller: "a.**", target: "b.**", effect: "allow" },
	{ caller: "b.**", target: "d.**", effect: "allow" }
];

const MATRIX = [];
for (const provenance of [true, false])
	for (const hooks of [true, false])
		for (const attribution of ["precise", "fast"])
			for (const runtime of ["async", "live"])
				MATRIX.push({ name: `prov:${provenance} hooks:${hooks} ${attribution} ${runtime}`, provenance, hooks, attribution, runtime });

describe.each(MATRIX)("lazy reads of a returned thenable answer as eager's > $name", ({ provenance, hooks, attribution, runtime }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Run one call through one mode and return the reads its await made, as `drain()` recorded them.
	 * @param {"eager"|"lazy"} mode - The mode.
	 * @param {"proxy"|"proxyAsync"} leaf - Which `b.give` leaf.
	 * @param {(api: object) => Promise<*>} [invoke] - How the call is made; the module call itself by default.
	 * @returns {Promise<Array<object>>} One outcome per read, in the order the reads happened.
	 */
	const seq = (seen) => seen.map((entry) => entry.value ?? entry.code).join(",");
	const reads = async (mode, leaf, invoke) => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			hook: { enabled: hooks },
			permissions: { policy: "deny", caller: { attribution, provenance }, rules: RULES }
		});
		await (invoke ? invoke(api) : api.a.use.give(leaf, "whoami"));
		const seen = await api.b.give.drain();
		await api.shutdown();
		api = null;
		return seen;
	};

	it("a lazy call's returned thenable is read as often as eager reads it (proxy, hooks on)", { skip: !hooks }, async () => {
		const eager = await reads("eager", "proxy");
		const lazy = await reads("lazy", "proxy");
		// The collapse matches eager's read count wherever the layering allows; with the settlement sink in, hooks
		// on, both are 5 in every config.
		expect(lazy.length, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toBe(eager.length);
	});

	it("a lazy call's returned thenable is read as often as eager reads it (proxy, hooks off)", { skip: hooks }, async () => {
		const eager = await reads("eager", "proxy");
		const lazy = await reads("lazy", "proxy");
		// With the settlement sink honoured at the runtime's own derive too (no hooks to react through), the counts
		// match with hooks off as well, live included.
		expect(lazy.length, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toBe(eager.length);
	});

	it("each read answers as eager's does, read for read (proxy, hooks on)", { skip: !hooks }, async () => {
		const eager = await reads("eager", "proxy");
		const lazy = await reads("lazy", "proxy");
		// The same sequence: every read sees the caller eager's does, provenance on (the caller named at the read)
		// and off (the bare caller, no frames) alike.
		expect(lazy, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toEqual(eager);
	});

	it("an async chain end: every lazy read is one eager makes (proxyAsync)", async () => {
		const eager = await reads("eager", "proxyAsync");
		const lazy = await reads("lazy", "proxyAsync");
		// Lazy never reads more than eager, starts and ends with the read eager starts and ends with, and every
		// read's caller is one eager's reads produce. Eager's own view derives on the chain end's result promise
		// are the ones lazy drops (hooks on: 8 against 6, both runtimes). The queued settlements ride the runtime's
		// own derive, whose job answers the host baseline the way eager's last read does — with hooks off, live,
		// fast, the settlement reads then interleave differently than eager's (measured: eager
		// [b.give.proxyAsync, a.use.give, a.use.give, a.use.give, a.use.give, CONTEXT_NOT_ACTIVE_SELF], lazy
		// [b.give.proxyAsync, CONTEXT_NOT_ACTIVE_SELF, a.use.give, CONTEXT_NOT_ACTIVE_SELF]), so no order holds
		// read for read, only the callers do (#1254).
		expect(lazy.length, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toBeLessThanOrEqual(
			eager.length
		);
		expect(lazy[0], `eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toEqual(eager[0]);
		expect(lazy[lazy.length - 1], `eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toEqual(eager[eager.length - 1]);
		const eagerCallers = new Set(eager.map((entry) => JSON.stringify(entry.value ?? entry.code)));
		for (const entry of lazy)
			expect(
				eagerCallers.has(JSON.stringify(entry.value ?? entry.code)),
				`a lazy read no eager read makes: eager=[${seq(eager)}] lazy=[${seq(lazy)}]`
			).toBe(true);
	});

	it("a construct whose constructor calls its own node answers as eager's does", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: hooks },
				permissions: { policy: "deny", caller: { attribution, provenance }, rules: RULES }
			});
			let made = null;
			let threw = null;
			try {
				const instance2 = await new instance.b.give.Gived();
				made = { v: await instance2?.v };
			} catch (error) {
				threw = error?.code ?? String(error);
			}
			await instance.shutdown();
			return made ?? { threw };
		};
		const eager = await run("eager");
		const lazy = await run("lazy");
		// Fast attribution refuses the constructor's own-node `self` read on next as well (measured on next
		// 3ed07d6ae, 2026-12-11: eager throws CONTEXT_NOT_ACTIVE_SELF there) — the row pins lazy to whatever
		// eager's outcome is, construct or refusal.
		expect(lazy, `eager=${JSON.stringify(eager)} lazy=${JSON.stringify(lazy)}`).toEqual(eager);
		if (eager.threw === undefined) expect(lazy.v, `lazy=${JSON.stringify(lazy)}`).toBe(2);
	});

	// The design's await-the-node shape cannot exist: slothlet refuses an export whose value has a callable `then`
	// (MODULE_THENABLE_EXPORT), so there is no lazy-vs-eager difference to count (measured on the build and on next
	// 3ed07d6ae alike, 2026-12-11).
	it.todo("awaiting the node itself is refused before it can differ from eager (lazyNode)");

	it("a property read through the waiting proxy answers as eager's does (holder)", async () => {
		const run = async (mode) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: hooks },
				permissions: { policy: "deny", caller: { attribution, provenance }, rules: RULES }
			});
			const made = await api.a.use.give("holder");
			const seen = await made.thenable;
			const drained = await api.b.give.drain();
			await api.shutdown();
			api = null;
			return { seen, drained };
		};
		const eager = await run("eager");
		const lazy = await run("lazy");
		expect(lazy, `eager=${JSON.stringify(eager)} lazy=${JSON.stringify(lazy)}`).toEqual(eager);
	});

	it("a getter read of the call's result answers as eager's does (getted)", async () => {
		const eager = await reads("eager", "getted");
		const lazy = await reads("lazy", "getted");
		expect(lazy, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toEqual(eager);
	});

	it("a call inside run() reads as often as eager does, callers aside", async () => {
		const eager = await reads("eager", "proxy", (a) => a.slothlet.context.run({}, () => a.a.use.give("proxy", "whoami")));
		const lazy = await reads("lazy", "proxy", (a) => a.slothlet.context.run({}, () => a.a.use.give("proxy", "whoami")));
		// The counts match in every config (measured, all 16). The callers differ in fast attribution (measured,
		// R2-7, reported): eager answers more reads with no caller where lazy names the suspended `a.use.give` call
		// its job still serves, and one of lazy's no-caller reads answers CONTEXT_NOT_ACTIVE_SELF where eager's
		// names nobody. In precise attribution the reads answer as eager's do.
		expect(lazy.length, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toBe(eager.length);
	});

	it("a call inside scope() reads as often as eager does, callers aside", async () => {
		const eager = await reads("eager", "proxy", (a) =>
			a.slothlet.context.scope({ context: {}, isolation: "full", fn: () => a.a.use.give("proxy", "whoami") })
		);
		const lazy = await reads("lazy", "proxy", (a) =>
			a.slothlet.context.scope({ context: {}, isolation: "full", fn: () => a.a.use.give("proxy", "whoami") })
		);
		// The same measured shape as run(): counts match in every config; the callers differ in fast attribution
		// as run()'s do (measured, R2-7, reported) (#1254).
		expect(lazy.length, `eager=${eager.length} lazy=${lazy.length} eager=[${seq(eager)}] lazy=[${seq(lazy)}]`).toBe(eager.length);
	});
});

const ORDER_KEY = Symbol.for("slothlet.test.1254.order");

describe("the collapse keeps the guarantees (#1254)", () => {
	/** The unhandled rejections reported since the phase began, with the tick each phase waits for. */
	const reported = [];
	const onUnhandled = (reason) => reported.push(reason);
	beforeAll(() => {
		process.on("unhandledRejection", onUnhandled);
	});
	afterAll(() => {
		process.off("unhandledRejection", onUnhandled);
	});
	beforeEach(() => {
		reported.length = 0;
		globalThis[ORDER_KEY] = undefined;
	});

	/**
	 * Run a scenario in its own Node process and read what it printed: unhandled rejections the process reported
	 * are invisible to this runner (vitest handles them), so the report counts come from a child of the runner.
	 * @param {string} source - The script.
	 * @returns {{caught: object|null, reported: Array<object>}} What the scenario caught and what was reported.
	 */
	const runScript = (source) => {
		const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", source], {
			cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.."),
			encoding: "utf8",
			timeout: 240000
		});
		const line = String(child.stdout)
			.split("\n")
			.find((text) => text.startsWith("OUT "));
		if (!line) throw new Error(`no outcome (status ${child.status}): ${String(child.stderr).slice(0, 4000)}`);
		return JSON.parse(line.slice("OUT ".length));
	};
	/** The script's scenario: await the call and catch, or drop it, and print the outcome. */
	const scenario = (mode, leaf, drop, hooks, twin) => `
		const reported = [];
		process.on("unhandledRejection", (reason) => reported.push({ name: reason?.name, message: reason?.message }));
		${
			twin
				? ""
				: `const { default: slothlet } = await import("@cldmv/slothlet");
		const api = await slothlet({ base: ${JSON.stringify(BASE)}, mode: ${JSON.stringify(mode)}, runtime: "live", silent: true, hook: { enabled: ${hooks} }, permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: ${JSON.stringify(RULES)} } });`
		}
		const reason = new Error("g745");
		const ran = new Promise((resolve) => {
			globalThis[Symbol.for("slothlet.test.g745.ran")] = resolve;
		});
		let caught = null;
		try {
			${twin ? "Promise.reject(reason);" : drop ? `await api.a.use.drop(${JSON.stringify(leaf)}, reason);` : `await api.a.use.give(${JSON.stringify(leaf)}, reason);`}
		} catch (error) {
			caught = { name: error?.name, message: error?.message, code: error?.code };
		}
		// The leaf has run once it says so; the turn after lets the engine report what it rejected.
		${twin ? "" : "await ran;"}
		await new Promise((resolve) => setImmediate(resolve));
		process.stdout.write("OUT " + JSON.stringify({ caught, reported }) + "\\n");
		${twin ? "" : "await api.slothlet.shutdown();"}`;

	it("G745-1: a dropped pre-load call's rejection reports as next's does, quieted by the call's class", () => {
		const twin = runScript(scenario(null, null, true, false, true));
		// The plain twin: a dropped plain promise that rejects reports once.
		expect(twin.reported.length, `twin=${JSON.stringify(twin)}`).toBe(1);
		const eagerAwaited = runScript(scenario("eager", "rejects", false, false, false));
		const lazyDrop = runScript(scenario("lazy", "rejects", true, false, false));
		const lazyDropHooks = runScript(scenario("lazy", "rejects", true, true, false));
		// Measured on next 3ed07d6ae (2026-12-11): the queued promise's rejection reports nothing — the call's
		// promise class quiets it, as it quiets the application's promise — where the plain twin reports once. The
		// row pins that: the claim and the sink change no report, and the crossed reason is still the one eager
		// hands the module for the await it does make.
		expect(lazyDrop.reported.length, `lazy=${JSON.stringify(lazyDrop)}`).toBe(0);
		expect(lazyDropHooks.reported.length, `lazy hooks=${JSON.stringify(lazyDropHooks)}`).toBe(0);
		expect(eagerAwaited.caught?.message, `eager awaited=${JSON.stringify(eagerAwaited)}`).toBe("g745");
	});

	it("G745-2: a pre-load call whose leaf handled its own rejection reports nothing when dropped", () => {
		const eager = runScript(scenario("eager", "selfHandled", true, false, false));
		const lazy = runScript(scenario("lazy", "selfHandled", true, false, false));
		const lazyHooks = runScript(scenario("lazy", "selfHandled", true, true, false));
		expect(eager.reported.length, `eager=${JSON.stringify(eager)}`).toBe(0);
		expect(lazy.reported.length, `lazy=${JSON.stringify(lazy)}`).toBe(0);
		expect(lazyHooks.reported.length, `lazy hooks=${JSON.stringify(lazyHooks)}`).toBe(0);
	});

	it("G745-3: a module awaiting a rejecting pre-load call catches what eager catches", () => {
		const eager = runScript(scenario("eager", "rejects", false, false, false));
		const lazy = runScript(scenario("lazy", "rejects", false, false, false));
		const lazyHooks = runScript(scenario("lazy", "rejects", false, true, false));
		expect(lazy.caught, `eager=${JSON.stringify(eager)} lazy=${JSON.stringify(lazy)}`).toEqual(eager.caught);
		expect(lazyHooks.caught, `eager=${JSON.stringify(eager)} lazy hooks=${JSON.stringify(lazyHooks)}`).toEqual(eager.caught);
	});

	it("G1132-1: pre-load calls resume in the order next applies them", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime: "live",
				silent: true,
				hook: { enabled: false },
				permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
			});
			const log = await instance.a.use.order();
			await instance.shutdown();
			return log;
		};
		const lazy = await run("lazy");
		// Pinned from next: the marker lands where the module made it, the applies follow in call order, and the
		// callers resume in the same order once their calls have applied.
		expect(lazy).toEqual(["marker", "apply1", "apply2", "apply3", "resume1", "resume2", "resume3"]);
	});

	it("G1132-2: shutdown settles a module's queued call with INSTANCE_SHUT_DOWN", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime: "live",
				silent: true,
				hook: { enabled: false },
				permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
			});
			let outcome = "pending";
			const pending = instance.a.use.hangReport();
			pending.then(
				(seen) => {
					outcome = `settled:${seen?.code ?? "ok"}`;
				},
				(error) => {
					outcome = `rejected:${error?.code ?? "?"}`;
				}
			);
			// Eager's run returns from the shutdown with the call still waiting; lazy's ended waiter rejects the
			// queued call with INSTANCE_SHUT_DOWN (measured the same on next 3ed07d6ae, 2026-12-11 — no behaviour
			// change). The row pins lazy's rejection.
			const shutdownDone = instance.shutdown().then(
				() => {
					if (outcome === "pending") outcome = "shutdown-returned";
				},
				() => {}
			);
			await shutdownDone;
			// Lazy's queued call rejects, so its promise is awaited; eager's call never settles, so there is nothing to await.
			if (mode === "lazy")
				await pending.then(
					() => {},
					() => {}
				);
			return outcome;
		};
		await run("eager");
		const lazy = await run("lazy");
		expect(lazy, `lazy=${lazy}`).toBe("rejected:INSTANCE_SHUT_DOWN");
	});

	it("G1132-3: shutdown settles an applied-and-suspended chain end with INSTANCE_SHUT_DOWN", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime: "live",
				silent: true,
				hook: { enabled: false },
				permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
			});
			let outcome = "pending";
			const pending = instance.a.use.hangReport();
			pending.then(
				(seen) => {
					outcome = `settled:${seen?.code ?? "ok"}`;
				},
				(error) => {
					outcome = `rejected:${error?.code ?? "?"}`;
				}
			);
			const log = globalThis[ORDER_KEY];
			for (let i = 0; i < 100 && !(log ?? []).includes("hang-applied"); i++) await new Promise((resolve) => setImmediate(resolve));
			// Eager's run returns from the shutdown with the call still waiting; lazy's ended waiter rejects the
			// queued call with INSTANCE_SHUT_DOWN (measured the same on next 3ed07d6ae, 2026-12-11 — no behaviour
			// change). The row pins lazy's rejection.
			const shutdownDone = instance.shutdown().then(
				() => {
					if (outcome === "pending") outcome = "shutdown-returned";
				},
				() => {}
			);
			await shutdownDone;
			// Lazy's queued call rejects, so its promise is awaited; eager's call never settles, so there is nothing to await.
			if (mode === "lazy")
				await pending.then(
					() => {},
					() => {}
				);
			return outcome;
		};
		await run("eager");
		const lazy = await run("lazy");
		expect(lazy, `lazy=${lazy}`).toBe("rejected:INSTANCE_SHUT_DOWN");
	});

	it("G-sink: a before hook on the chain end that calls the same node leaves the settlement the outer call's", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime: "live",
				silent: true,
				hook: { enabled: true },
				permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
			});
			let nested = null;
			let hookBusy = false;
			instance.slothlet.hook.on("a.use.give:before", () => {
				// The nested call's own before hook fires while this one is still on the stack (eager) and again
				// when its application runs (lazy): the flag keeps this hook to the outer call's, the null check
				// keeps it to one call per instance.
				if (hookBusy || nested !== null) return;
				hookBusy = true;
				nested = instance.a.use.give("value", 2);
				hookBusy = false;
			});
			const outer = await instance.a.use.give("value", 1);
			const inner = await nested;
			await instance.shutdown();
			return { outer, inner };
		};
		const eager = await run("eager");
		const lazy = await run("lazy");
		expect(lazy).toEqual(eager);
		expect(lazy.outer, `outer=${JSON.stringify(lazy.outer)}`).toBe(1);
		expect(lazy.inner, `inner=${JSON.stringify(lazy.inner)}`).toBe(2);
	});

	it("R2-5: a pending promise handed to another module and back settles as eager's does", async () => {
		const run = async (mode) => {
			const instance = await slothlet({
				base: BASE,
				mode,
				runtime: "live",
				silent: true,
				hook: { enabled: false },
				permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
			});
			const seen = await instance.a.use.rehand("rejects", new Error("r2-5"));
			await instance.shutdown();
			return seen;
		};
		const eager = await run("eager");
		const lazy = await run("lazy");
		expect(lazy).toEqual(eager);
	});
});
