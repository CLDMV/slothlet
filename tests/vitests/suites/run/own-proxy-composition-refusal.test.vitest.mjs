/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/own-proxy-composition-refusal.test.vitest.mjs
 *	@Date: 2026-12-23T09:38:20-08:00 (1798047500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T09:48:41-08:00 (1798048121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview With the freeze option off, sealing or freezing a node composed over a module's own Proxy, or a node held
 * that fronts one, is refused before the Proxy's traps are asked (#1464).
 *
 * @description
 * The node holds named exports beside the Proxy default export, so it is api structure. The refusal answers before any
 * trap of the module's Proxy runs, the node stays open, and its reads are unchanged. With the option on the same closings
 * are made through the Proxy's traps (see `own-proxy-composition-writes`).
 *
 * Fixture: `api_tests/api_test_own_proxy_run`, as in `own-proxy-composition-writes`.
 * @module tests/vitests/suites/run/own-proxy-composition-refusal
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_own_proxy_run/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The module-Proxy node's state before any row wrote it. */
const cleanDef = JSON.stringify({ n: 0, b: 0, v: 0 });

describe.each(
	CONFIGS.flatMap((config) => [
		{ ...config, permissions: false },
		{ ...config, permissions: true }
	])
)(
	"a composed Proxy node and a held node fronting one refuse sealing and freezing ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api with the freeze option off, and the permission system on when the config asks for it.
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
		 * What a closing answered, with the module's state and the traps the Proxy was asked on.
		 * @param {function(): *} make - The closing.
		 * @returns {Promise<string>} What it answered, the module-Proxy node's state and the traps' names.
		 */
		async function outcome(make) {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make();
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${JSON.stringify(globalThis.PXT.def)} / ${kinds.join(",") || "-"}`;
		}

		it("C1: sealing and freezing the composed Proxy node is refused, and no trap of the Proxy runs", async () => {
			const api = await boot();
			const seal = await outcome(() => Object.seal(api.m.def));
			expect(seal.startsWith("threw API_STRUCTURE_CLOSE_REFUSED")).toBe(true);
			expect(seal.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(Object.isSealed(api.m.def)).toBe(false);
			const fresh = await boot();
			const freeze = await outcome(() => Object.freeze(fresh.m.def));
			expect(freeze.startsWith("threw API_STRUCTURE_CLOSE_REFUSED")).toBe(true);
			expect(freeze.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(Object.isFrozen(fresh.m.def)).toBe(false);
			expect(fresh.m.def.n).toBe(0);
			expect(fresh.m.def.ownN).toBeTypeOf("function");
		});

		it("C6: sealing and freezing the held node is refused, and the node it fronts stays as it was", async () => {
			const api = await boot();
			await api.m.wr.hold();
			const seal = await outcome(() => Object.seal(api.held));
			expect(seal.startsWith("threw API_STRUCTURE_CLOSE_REFUSED")).toBe(true);
			expect(seal.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(Object.isSealed(api.m.def)).toBe(false);
			expect(Object.isSealed(api.held)).toBe(false);
			const fresh = await boot();
			await fresh.m.wr.hold();
			const freeze = await outcome(() => Object.freeze(fresh.held));
			expect(freeze.startsWith("threw API_STRUCTURE_CLOSE_REFUSED")).toBe(true);
			expect(Object.isFrozen(fresh.m.def)).toBe(false);
			expect(fresh.m.def.n).toBe(0);
		});
	}
);
