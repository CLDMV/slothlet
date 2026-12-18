/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/own-proxy-outside-run-writes.test.vitest.mjs
 *	@Date: 2026-12-13T22:42:22-08:00 (1797230542)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T10:05:11-08:00 (1797271511)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Outside a run, and under partial isolation, a write to a node fronting a module's own Proxy goes to the
 * module's Proxy and its traps decide (#1394).
 *
 * @description
 * The issue's own example: a host `api.m.def.n = 5`, or a module's write through `self`, used to answer ok while the
 * module's Proxy target kept 0 and its set trap never ran — the write was stored on the node's own shell instead. O1: a
 * set, a definition, a removal and a prototype set through the api reach the Proxy's traps — the trap is called, the
 * target changes, and the api reads back what the target holds. O2: the same through `self` (module code writing its
 * own node, the owner's own writers beside it). O3: under
 * partial isolation, the same writes through the scope's view. O5: after the api deletes a member, a write below it
 * still goes through the Proxy's traps, never onto the layer the build put over it. O6: the owner module's writes
 * through `self` reach the traps with permissions on too. O4: a trap that answers false is
 * honoured (the write throws TypeError, nothing is stored), and one that throws has its throw carried.
 *
 * Fixture: `api_tests/api_test_own_proxy_run` — `m.def` a module's own Proxy over a plain object with logged
 * write-shaped traps, `m.wr` functions that write through `self`, `m.deny` a Proxy whose write traps answer false,
 * `m.thr` a Proxy whose set trap throws.
 * @module tests/vitests/suites/run/own-proxy-outside-run-writes
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_own_proxy_run/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The module-Proxy node's state before any row wrote it (the `v` getter answers as JSON.stringify reads it). */
const cleanDef = JSON.stringify({ n: 0, b: 0, v: 0 });

describe.each(
	CONFIGS.flatMap((config) => [
		{ ...config, permissions: false },
		{ ...config, permissions: true }
	])
)(
	"outside a run a write to a module's own Proxy reaches its traps ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api, with the permission system on when the config asks for it.
		 * @returns {Promise<object>} The api.
		 */
		async function boot() {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions ? { permissions: { mode: "on", policy: "allow" } } : {})
			});
			opened.push(api);
			await api.m.def;
			await api.m.wr;
			return api;
		}

		/**
		 * What a write made outside a run answered, with the module's state and the traps the Proxy was asked on.
		 * @param {function(): *} make - The write.
		 * @param {string} [id="def"] - The key the target under test is kept under on `globalThis.PXT`, so the row
		 *   reports the state of the Proxy it drove.
		 * @returns {Promise<string>} What the write answered, the target's state and the traps' names.
		 */
		async function outcome(make, id = "def") {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make();
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const state = JSON.stringify(globalThis.PXT[id]);
			// The fixture's logged() set trap forwards the receiver, so the engine's data-property write on it asks the
			// receiver's defineProperty trap beside the set: the kinds are deduped, so a row pins which KINDS ran.
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${state} / ${kinds.join(",") || "-"}`;
		}

		it("O1: a set, a definition, a removal and a prototype set through the api reach the Proxy's traps", async () => {
			const api = await boot();
			expect(await outcome(() => ((api.m.def.n = 5), "made"))).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / set`);
			expect(api.m.def.n).toBe(5);
			expect(
				await outcome(() => {
					Object.defineProperty(api.m.def, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
					return "made";
				})
			).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0, dn: 2 })} / defineProperty`);
			expect(api.m.def.dn).toBe(2);
			expect(await outcome(() => (delete api.m.def.n, "made"))).toBe(`made / ${JSON.stringify({ b: 0, v: 0, dn: 2 })} / deleteProperty`);
			expect("n" in api.m.def).toBe(false);
			expect(
				await outcome(() => {
					Object.setPrototypeOf(api.m.def, { p: 1 });
					return "made";
				})
			).toBe(`made / ${JSON.stringify({ b: 0, v: 0, dn: 2 })} / setPrototypeOf`);
			expect(globalThis.PXT.def.p).toBe(1);
		});

		it("O2: a module's write through self reaches the Proxy's traps the same way", async () => {
			const api = await boot();
			expect(await outcome(() => (api.m.wr.setN(6), "made"))).toBe(`made / ${JSON.stringify({ n: 6, b: 0, v: 0 })} / set`);
			expect(api.m.def.n).toBe(6);
			expect(await outcome(() => (api.m.wr.defineDn(3), "made"))).toBe(
				`made / ${JSON.stringify({ n: 6, b: 0, v: 0, dn: 3 })} / defineProperty`
			);
			expect(api.m.def.dn).toBe(3);
			expect(await outcome(() => (api.m.wr.deleteN(), "made"))).toBe(`made / ${JSON.stringify({ b: 0, v: 0, dn: 3 })} / deleteProperty`);
			expect("n" in api.m.def).toBe(false);
			expect(await outcome(() => (api.m.wr.setProto({ p: 1 }), "made"))).toBe(
				`made / ${JSON.stringify({ b: 0, v: 0, dn: 3 })} / setPrototypeOf`
			);
			expect(globalThis.PXT.def.p).toBe(1);
		});

		it("O3: under partial isolation the same writes through the scope's view reach the Proxy's traps", async () => {
			const api = await boot();
			const out = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: async (view) => ({
					set: await outcome(() => ((view.m.def.n = 5), "made")),
					define: await outcome(() => {
						Object.defineProperty(view.m.def, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
						return "made";
					}),
					remove: await outcome(() => (delete view.m.def.n, "made")),
					proto: await outcome(() => {
						Object.setPrototypeOf(view.m.def, { p: 1 });
						return "made";
					})
				})
			});
			expect(out.set).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / set`);
			expect(out.define).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0, dn: 2 })} / defineProperty`);
			expect(out.remove).toBe(`made / ${JSON.stringify({ b: 0, v: 0, dn: 2 })} / deleteProperty`);
			expect(out.proto).toBe(`made / ${JSON.stringify({ b: 0, v: 0, dn: 2 })} / setPrototypeOf`);
			// `n` was removed mid-row, so it reads back undefined; what survived is `dn`, the prototype and the
			// raw target's `p`.
			expect(api.m.def.n).toBeUndefined();
			expect(api.m.def.dn).toBe(2);
			expect("n" in api.m.def).toBe(false);
			expect(api.m.def.p).toBe(1);
			expect(globalThis.PXT.def.p).toBe(1);
		});

		// A key the module deleted is still the Proxy's to answer: a write below it goes through the Proxy's traps, never
		// onto the layer the build put over it (#1394 round 2).
		it("O5: after the api deletes a member, a module's write through self still reaches the Proxy's traps", async () => {
			const api = await boot();
			expect(await outcome(() => (delete api.m.def.n, "made"))).toBe(`made / ${JSON.stringify({ b: 0, v: 0 })} / deleteProperty`);
			expect("n" in api.m.def).toBe(false);
			// `n` re-created by the write is appended to the target's key order, so the state string names it last.
			expect(await outcome(() => (api.m.wr.setN(7), "made"))).toBe(`made / ${JSON.stringify({ b: 0, v: 0, n: 7 })} / set`);
			expect(api.m.def.n).toBe(7);
			expect(await outcome(() => ((api.m.def.n = 8), "made"))).toBe(`made / ${JSON.stringify({ b: 0, v: 0, n: 8 })} / set`);
			expect(api.m.def.n).toBe(8);
		});

		// The owner module's writes through `self` (the issue's own example: a module writing its own node) reach the
		// Proxy's traps with permissions on as off.
		it("O6: the owner module's writes through self reach the Proxy's traps with permissions on too", async () => {
			const api = await boot();
			expect(await outcome(() => (api.m.def.ownN(9), "made"))).toBe(`made / ${JSON.stringify({ n: 9, b: 0, v: 0 })} / set`);
			expect(api.m.def.n).toBe(9);
			expect(await outcome(() => (api.m.def.ownProto({ p: 1 }), "made"))).toBe(
				`made / ${JSON.stringify({ n: 9, b: 0, v: 0 })} / setPrototypeOf`
			);
			expect(globalThis.PXT.def.p).toBe(1);
		});

		it("O4: a trap that answers false is honoured and one that throws carries its throw", async () => {
			const api = await boot();
			await api.m.deny;
			// The engine's TypeError text is V8's; the row pins the kind and that nothing was stored.
			const denied = await outcome(() => ((api.m.deny.n = 5), "made"), "deny");
			expect(denied.startsWith("threw TypeError")).toBe(true);
			expect(denied.endsWith(` / ${cleanDef} / set`)).toBe(true);
			expect(JSON.stringify(globalThis.PXT.deny)).toBe(cleanDef);
			await api.m.thr;
			expect(await outcome(() => ((api.m.thr.n = 5), "made"), "thr")).toBe(`threw Error: THR_SET / ${cleanDef} / set`);
			expect(JSON.stringify(globalThis.PXT.thr)).toBe(cleanDef);
		});

		// A definition, removal or prototype set through the api reaches the trap of the Proxy under test: a trap that
		// answers false is honoured (the engine's TypeError, nothing stored), one that forwards is the state's change.
		it("O7: define, delete and setPrototypeOf reach the deny Proxy's traps, whose false answers are honoured", async () => {
			const api = await boot();
			await api.m.deny;
			const denied = await outcome(() => {
				Object.defineProperty(api.m.deny, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
				return "made";
			}, "deny");
			expect(denied.startsWith("threw TypeError")).toBe(true);
			expect(denied.endsWith(` / ${cleanDef} / defineProperty`)).toBe(true);
			expect(JSON.stringify(globalThis.PXT.deny)).toBe(cleanDef);
			const removed = await outcome(() => (delete api.m.deny.n, "made"), "deny");
			expect(removed.startsWith("threw TypeError")).toBe(true);
			expect(removed.endsWith(` / ${cleanDef} / deleteProperty`)).toBe(true);
			expect(JSON.stringify(globalThis.PXT.deny)).toBe(cleanDef);
			const proto = await outcome(() => {
				Object.setPrototypeOf(api.m.deny, { p: 1 });
				return "made";
			}, "deny");
			expect(proto.startsWith("threw TypeError")).toBe(true);
			expect(proto.endsWith(` / ${cleanDef} / setPrototypeOf`)).toBe(true);
			expect(JSON.stringify(globalThis.PXT.deny)).toBe(cleanDef);
		});

		it("O8: define, delete and setPrototypeOf reach the throwing Proxy's traps, which forward and are logged", async () => {
			const api = await boot();
			await api.m.thr;
			expect(
				await outcome(() => {
					Object.defineProperty(api.m.thr, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
					return "made";
				}, "thr")
			).toBe(`made / ${JSON.stringify({ n: 0, b: 0, v: 0, dn: 2 })} / defineProperty`);
			expect(api.m.thr.dn).toBe(2);
			expect(await outcome(() => (delete api.m.thr.dn, "made"), "thr")).toBe(
				`made / ${JSON.stringify({ n: 0, b: 0, v: 0 })} / deleteProperty`
			);
			expect("dn" in api.m.thr).toBe(false);
			expect(
				await outcome(() => {
					Object.setPrototypeOf(api.m.thr, { p: 1 });
					return "made";
				}, "thr")
			).toBe(`made / ${JSON.stringify({ n: 0, b: 0, v: 0 })} / setPrototypeOf`);
			expect(api.m.thr.p).toBe(1);
			expect(globalThis.PXT.thr.p).toBe(1);
		});
	}
);

describe.each(
	CONFIGS.flatMap((config) => [
		{ ...config, permissions: { mode: "disabled" } },
		{ ...config, permissions: { mode: "on", policy: "deny", rules: [{ caller: "m.**", target: "m.**", effect: "allow" }] } }
	])
)(
	"outside a run the traps' own answers hold under the permission system ($mode, $runtime, $permissions)",
	({ mode, runtime, permissions }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api under the block's permission config.
		 * @returns {Promise<object>} The api.
		 */
		async function boot() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			opened.push(api);
			await api.m.def;
			await api.m.deny;
			await api.m.thr;
			await api.m.wr;
			return api;
		}

		/**
		 * What a write made outside a run answered, with the target's state and the traps the Proxy was asked on.
		 * @param {function(): *} make - The write.
		 * @param {string} id - The key the target under test is kept under on `globalThis.PXT`.
		 * @returns {Promise<string>} What the write answered, the target's state and the traps' names.
		 */
		async function outcome(make, id) {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make();
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const state = JSON.stringify(globalThis.PXT[id]);
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${state} / ${kinds.join(",") || "-"}`;
		}

		it("P1: a set, definition, removal and prototype set reach the traps the same way under the system", async () => {
			const api = await boot();
			expect(await outcome(() => ((api.m.def.n = 5), "made"), "def")).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / set`);
			expect(api.m.def.n).toBe(5);
			expect(
				await outcome(() => {
					Object.defineProperty(api.m.def, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
					return "made";
				}, "def")
			).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0, dn: 2 })} / defineProperty`);
			expect(await outcome(() => (delete api.m.def.dn, "made"), "def")).toBe(
				`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / deleteProperty`
			);
			expect(
				await outcome(() => {
					Object.setPrototypeOf(api.m.def, { p: 1 });
					return "made";
				}, "def")
			).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / setPrototypeOf`);
			expect(globalThis.PXT.def.p).toBe(1);
		});

		it("P2: the deny and throwing Proxies' traps decide under the system too", async () => {
			const api = await boot();
			const denied = await outcome(() => ((api.m.deny.n = 5), "made"), "deny");
			expect(denied.startsWith("threw TypeError")).toBe(true);
			expect(denied.endsWith(` / ${cleanDef} / set`)).toBe(true);
			const thrown = await outcome(() => ((api.m.thr.n = 5), "made"), "thr");
			expect(thrown).toBe(`threw Error: THR_SET / ${cleanDef} / set`);
			expect(JSON.stringify(globalThis.PXT.deny)).toBe(cleanDef);
			expect(JSON.stringify(globalThis.PXT.thr)).toBe(cleanDef);
		});

		it("P3: the owner module's write through self reaches the traps under the system", async () => {
			const api = await boot();
			expect(await outcome(() => (api.m.def.ownN(9), "made"), "def")).toBe(`made / ${JSON.stringify({ n: 9, b: 0, v: 0 })} / set`);
			expect(api.m.def.n).toBe(9);
		});
	}
);
