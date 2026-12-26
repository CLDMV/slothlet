/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/own-proxy-composition-writes.test.vitest.mjs
 *	@Date: 2026-12-14T03:29:22-08:00 (1797247762)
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
 * @fileoverview A composed Proxy node, a held node fronting one, and a mid-run seal route their writes like the Proxy
 * node does (#1394).
 *
 * @description
 * C1: sealing or freezing a node the build composed over a module's own Proxy (a Proxy default export beside named
 * exports) works — the members the layer holds itself are fixed on the node, the Proxy's members through the Proxy's
 * traps — and the node reads back sealed. C2: a write, definition and removal of a member the layer holds itself are
 * the node's own: the Proxy is never asked. C3: a module held the Proxy (`self.held = self.m.def`), so the held node
 * fronts the m.def node — every write-shaped change through it delegates to the node it fronts, its checks and
 * refusals included, so a write lands exactly where the same write through m.def lands; outside a run the Proxy's
 * traps answer, inside a full run the write is refused. C5: the delegation reaches the members the fronted node holds
 * itself. C6: sealing or freezing the held node seals the node it fronts. C8: a partial-isolation write through the
 * held node reaches the traps as through m.def, and a nested run's inner view refuses. C9: a chain of nodes fronting
 * nodes answers shallow and refuses past the depth bound (a true cycle cannot be built by self-writes, which make a
 * fresh node every time). C7 (its own block): a write through held is checked at both paths — the one the caller
 * wrote at and the fronted node's real one — and both must allow. C4: the node sealed while a run is open routes the
 * run's later writes through the refusal (which a Proxy node answers), not through a change the run keeps.
 *
 * Fixture: `api_tests/api_test_own_proxy_run` — `m.def` a module's own Proxy over a plain object with logged
 * write-shaped traps, beside the named exports `ownN` and `ownProto` that make the node composed, and `m.wr`'s
 * `hold()` (the Proxy on `self.held`), `setHeld()` (a write through held from module code), and `deepChain()` (a
 * chain of nodes each fronting the previous).
 * @module tests/vitests/suites/run/own-proxy-composition-writes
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
	"a composed Proxy node, a held node fronting one, and a mid-run seal route their writes like the Proxy node does ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api with the freeze option on (the rows seal and freeze nodes as their setup), and the permission system on
		 * when the config asks for it.
		 * @returns {Promise<object>} The api.
		 */
		async function boot() {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				api: { mutations: { freeze: true } },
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
		 * @returns {Promise<string>} What the write answered, the module-Proxy node's state and the traps' names.
		 */
		async function outcome(make) {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make();
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const state = JSON.stringify(globalThis.PXT.def);
			// The fixture's logged() set trap forwards the receiver, so the engine's data-property write on it asks the
			// receiver's defineProperty trap beside the set: the kinds are deduped, so a row pins which KINDS ran.
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${state} / ${kinds.join(",") || "-"}`;
		}

		it("C1: sealing and freezing the composed Proxy node work, its members fixed through the node and the Proxy", async () => {
			const api = await boot();
			expect(await outcome(() => (Object.seal(api.m.def), "made"))).toBe(`made / ${cleanDef} / preventExtensions,defineProperty`);
			expect(Object.isSealed(api.m.def)).toBe(true);
			const fresh = await boot();
			expect(await outcome(() => (Object.freeze(fresh.m.def), "made"))).toBe(`made / ${cleanDef} / preventExtensions,defineProperty`);
			expect(Object.isFrozen(fresh.m.def)).toBe(true);
			expect(fresh.m.def.n).toBe(0);
			expect(fresh.m.def.ownN).toBeTypeOf("function");
		});

		it("C2: a write, definition and removal of a member the layer holds itself stay the node's own", async () => {
			const api = await boot();
			expect(await outcome(() => ((api.m.def.ownN = 7), "made"))).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownN).toBe(7);
			expect(await outcome(() => ((api.m.def.ownN = 8), "made"))).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownN).toBe(8);
			expect(
				await outcome(() => {
					Object.defineProperty(api.m.def, "ownProto", { value: 3, writable: true, enumerable: true, configurable: true });
					return "made";
				})
			).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownProto).toBe(3);
			expect(await outcome(() => (delete api.m.def.ownProto, "made"))).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownProto).toBeUndefined();
		});

		// A module held the Proxy (`self.held = self.m.def`): the stored member's node fronts the m.def node
		// itself (setOwnedProperty wraps the unwrapped view's node), and every write-shaped change through it
		// delegates to the node it fronts — the fronted node's own traps answer, its checks and refusals
		// included — so a write through held lands exactly where the same write through m.def lands, and
		// nothing lands on held's own shell (#1394).
		it("C3: outside a run a write to the Proxy the module held reaches the Proxy's traps", async () => {
			const api = await boot();
			await api.m.wr.hold();
			expect(await outcome(() => ((api.held.n = 14), "made"))).toBe(`made / ${JSON.stringify({ n: 14, b: 0, v: 0 })} / set`);
			expect(api.held.n).toBe(14);
			expect(
				await outcome(() => {
					Object.defineProperty(api.held, "dn", { value: 2, writable: true, enumerable: true, configurable: true });
					return "made";
				})
			).toBe(`made / ${JSON.stringify({ n: 14, b: 0, v: 0, dn: 2 })} / defineProperty`);
			expect(api.held.dn).toBe(2);
			expect(await outcome(() => (delete api.held.dn, "made"))).toBe(`made / ${JSON.stringify({ n: 14, b: 0, v: 0 })} / deleteProperty`);
			expect("dn" in api.held).toBe(false);
			expect(
				await outcome(() => {
					Object.setPrototypeOf(api.held, { p: 1 });
					return "made";
				})
			).toBe(`made / ${JSON.stringify({ n: 14, b: 0, v: 0 })} / setPrototypeOf`);
			expect(api.held.p).toBe(1);
			expect(globalThis.PXT.def.p).toBe(1);
			// Identity stays as it is: the held node is its own node fronting the m.def one (#1394).
			expect(api.held).not.toBe(api.m.def);
		});

		it("C3: inside a full run a write to the Proxy the module held is refused", async () => {
			const api = await boot();
			await api.m.wr.hold();
			const out = await api.slothlet.context.run.self({ who: "r" }, async (view) => ({
				set: await outcome(() => ((view.held.n = 13), "made")),
				target: JSON.stringify(globalThis.PXT.def)
			}));
			expect(out.set.startsWith("threw RUN_PROXY_WRITE_REFUSED")).toBe(true);
			expect(out.set.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(out.target).toBe(cleanDef);
			expect(api.held.n).toBe(0);
		});

		// The delegation reaches the members the fronted node holds itself: a write through held lands on the
		// m.def node's own member, never on the held node's shell.
		it("C5: a write to a member the fronted node holds itself lands on the fronted node", async () => {
			const api = await boot();
			await api.m.wr.hold();
			expect(await outcome(() => ((api.held.ownN = 7), "made"))).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownN).toBe(7);
			expect(api.held.ownN).toBe(7);
			expect(
				await outcome(() => {
					Object.defineProperty(api.held, "ownProto", { value: 3, writable: true, enumerable: true, configurable: true });
					return "made";
				})
			).toBe(`made / ${cleanDef} / -`);
			expect(api.m.def.ownProto).toBe(3);
		});

		it("C6: sealing and freezing the held node seal the node it fronts", async () => {
			const api = await boot();
			await api.m.wr.hold();
			expect(await outcome(() => (Object.seal(api.held), "made"))).toBe(`made / ${cleanDef} / preventExtensions,defineProperty`);
			expect(Object.isSealed(api.m.def)).toBe(true);
			expect(Object.isSealed(api.held)).toBe(true);
			const fresh = await boot();
			await fresh.m.wr.hold();
			expect(await outcome(() => (Object.freeze(fresh.held), "made"))).toBe(`made / ${cleanDef} / preventExtensions,defineProperty`);
			expect(Object.isFrozen(fresh.m.def)).toBe(true);
			expect(fresh.m.def.n).toBe(0);
		});

		it("C8: under partial isolation a write through the held node reaches the traps, as through m.def", async () => {
			const api = await boot();
			await api.m.wr.hold();
			const out = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: async (view) => ({
					set: await outcome(() => ((view.held.n = 5), "made"))
				})
			});
			expect(out.set).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / set`);
			expect(api.held.n).toBe(5);
		});

		it("C8: in nested runs the inner view's write through the held node is refused", async () => {
			const api = await boot();
			await api.m.wr.hold();
			await api.slothlet.context.run.self({ who: "outer" }, async () => {
				const out = await api.slothlet.context.run.self({ who: "inner" }, async (view) => ({
					set: await outcome(() => ((view.held.n = 13), "made"))
				}));
				expect(out.set.startsWith("threw RUN_PROXY_WRITE_REFUSED")).toBe(true);
				expect(out.set.endsWith(` / ${cleanDef} / -`)).toBe(true);
			});
			expect(api.held.n).toBe(0);
		});

		// A chain of nodes each fronting the previous is answered down to the node that holds the member; past
		// the depth bound it refuses rather than recursing forever. A true cycle (a node fronting a node that
		// fronts it) cannot be built by self-writes — every write makes a fresh node — so the row drives the
		// guard with a chain deeper than the bound (#1394).
		it("C9: a chain of nodes fronting nodes answers shallow and refuses past the depth bound", async () => {
			const api = await boot();
			await api.m.wr;
			await api.m.wr.deepChain(80);
			expect(await outcome(() => ((api.chain3.q = 1), "made"))).toBe(`made / ${cleanDef} / -`);
			expect(api.chain0.q).toBe(1);
			const deep = await outcome(() => ((api.chain79.q = 2), "made"));
			expect(deep.startsWith("threw API_DELEGATION_CYCLE_REFUSED")).toBe(true);
			expect(JSON.stringify(globalThis.PXT.def)).toBe(cleanDef);
		});

		it("C4: the node sealed while a run is open refuses the run's later writes to it", async () => {
			const api = await boot();
			const out = await api.slothlet.context.run.self({ who: "r" }, async (view) => ({
				seal: await outcome(() => (Object.seal(api.m.def), "made")),
				set: await outcome(() => ((view.m.def.n = 5), "made")),
				remove: await outcome(() => (delete view.m.def.n, "made")),
				proto: await outcome(() => {
					Object.setPrototypeOf(view.m.def, { p: 1 });
					return "made";
				})
			}));
			expect(out.seal).toBe(`made / ${cleanDef} / preventExtensions,defineProperty`);
			expect(Object.isSealed(api.m.def)).toBe(true);
			expect(out.set.startsWith("threw RUN_PROXY_WRITE_REFUSED")).toBe(true);
			expect(out.set.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(out.remove.startsWith("threw RUN_PROXY_WRITE_REFUSED")).toBe(true);
			expect(out.remove.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(out.proto.startsWith("threw RUN_PROXY_WRITE_REFUSED")).toBe(true);
			expect(out.proto.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(api.m.def.n).toBe(0);
		});
	}
);

describe.each(
	CONFIGS.flatMap((config) => [
		{ ...config, rules: [{ caller: "m.wr.**", target: "held.**", effect: "allow" }] },
		{ ...config, rules: [{ caller: "m.wr.**", target: "m.def.**", effect: "allow" }] },
		{
			...config,
			rules: [
				{ caller: "m.wr.**", target: "held.**", effect: "allow" },
				{ caller: "m.wr.**", target: "m.def.**", effect: "allow" }
			]
		}
	])
)(
	"a write through held is checked at both paths under a deny policy ($mode, $runtime, rules on $rules.0.target)",
	({ mode, runtime, rules }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api under the deny policy with the block's allow rules, and hold the Proxy on `held` by the
		 * host's own assignment — a host write meets no rules, so the block's denials are the module write's
		 * own (the module's `hold()` would be denied under the def-path-only rules before it could run).
		 * @returns {Promise<object>} The api.
		 */
		async function boot() {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "deny", rules }
			});
			opened.push(api);
			await api.m.def;
			await api.m.wr;
			api.held = api.m.def;
			await api.held;
			return api;
		}

		/**
		 * What the module's write through held answered, with the module's state and the traps the Proxy was asked on.
		 * @param {function(): *} make - The write.
		 * @returns {Promise<string>} What the write answered, the module-Proxy node's state and the traps' names.
		 */
		async function outcome(make) {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make();
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const state = JSON.stringify(globalThis.PXT.def);
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${state} / ${kinds.join(",") || "-"}`;
		}

		it("C7: the write needs the path it was written at and the fronted node's real path to both allow", async () => {
			const api = await boot();
			const got = await outcome(() => (api.m.wr.setHeld(5), "made"));
			const onlyHeld = rules.length === 1 && rules[0].target === "held.**";
			const onlyDef = rules.length === 1 && rules[0].target === "m.def.**";
			if (onlyHeld) {
				// The held path allowed, the fronted node's real path denied: refused before the Proxy's trap ran.
				expect(got.startsWith("threw PERMISSION_DENIED")).toBe(true);
				expect(got.endsWith(` / ${cleanDef} / -`)).toBe(true);
				expect(api.held.n).toBe(0);
			} else if (onlyDef) {
				// The fronted node's real path allowed, the path the caller wrote at denied: refused at the held node.
				expect(got.startsWith("threw PERMISSION_DENIED")).toBe(true);
				expect(got.endsWith(` / ${cleanDef} / -`)).toBe(true);
				expect(api.held.n).toBe(0);
			} else {
				expect(got).toBe(`made / ${JSON.stringify({ n: 5, b: 0, v: 0 })} / set`);
				expect(api.held.n).toBe(5);
			}
		});
	}
);
