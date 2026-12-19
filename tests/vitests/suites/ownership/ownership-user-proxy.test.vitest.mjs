/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-user-proxy.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The ownership walk at load does not run a module's own Proxy traps (#1525).
 *
 * @description
 * A module exports a Proxy whose traps record how often they run. Slothlet walks the loaded tree to record who owns each
 * path; reading a node that fronts the module's own Proxy through the walk runs the Proxy's `get`, `has` and
 * `getOwnPropertyDescriptor` traps, which plain JavaScript never does at import and which lazy mode never does either (a lazy
 * node is not walked below). The walk records the Proxy's own path, and none below it: its members are the Proxy's to answer.
 *
 * - Unit rows: `OwnershipManager.registerSubtree` over an object holding such a Proxy runs none of its traps, records the Proxy's
 *   own path, and records nothing under it; a plain object beside it is walked as before.
 * - Load rows: in every runtime and hook configuration, an eager load of the fixture `api_test_symbol_unloaded` runs the same
 *   number of the Proxy's traps as a lazy one.
 *
 * @module tests/vitests/suites/ownership/ownership-user-proxy
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { OwnershipManager } from "#handlers/ownership";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";

describe("OwnershipManager.registerSubtree and a module's own Proxy", () => {
	/**
	 * A mock sufficient for the manager.
	 * @returns {object} The mock.
	 */
	const makeMock = () => ({ config: {}, debug: () => {}, SlothletError, SlothletWarning });

	/**
	 * A Proxy over `{ mark }` that counts each trap.
	 * @returns {{proxy: object, traps: string[]}} The Proxy and its trap calls.
	 */
	const counting = () => {
		const traps = [];
		const proxy = new Proxy(
			{ mark: "inside" },
			{
				get: (target, prop, receiver) => (traps.push("get"), Reflect.get(target, prop, receiver)),
				has: (target, prop) => (traps.push("has"), Reflect.has(target, prop)),
				getOwnPropertyDescriptor: (target, prop) => (
					traps.push("getOwnPropertyDescriptor"),
					Reflect.getOwnPropertyDescriptor(target, prop)
				),
				ownKeys: (target) => (traps.push("ownKeys"), Reflect.ownKeys(target))
			}
		);
		return { proxy, traps };
	};

	it("runs none of the Proxy's traps, however deep it sits", () => {
		const { proxy, traps } = counting();
		const ownership = new OwnershipManager(makeMock());
		ownership.registerSubtree({ nested: { conn: proxy } }, "mod1", "");
		expect(traps).toEqual([]);
	});

	it("records the Proxy's own path and nothing under it", () => {
		const { proxy } = counting();
		const ownership = new OwnershipManager(makeMock());
		ownership.registerSubtree({ nested: { conn: proxy, plain: { value: 1 } } }, "mod1", "");
		expect(ownership.getCurrentOwner("nested.conn")?.moduleID).toBe("mod1");
		expect(ownership.getCurrentOwner("nested.conn.mark")).toBeNull();
	});

	it("walks a plain object beside it as before", () => {
		const { proxy } = counting();
		const ownership = new OwnershipManager(makeMock());
		ownership.registerSubtree({ nested: { conn: proxy, plain: { value: 1 } } }, "mod1", "");
		expect(ownership.getCurrentOwner("nested.plain")?.moduleID).toBe("mod1");
		expect(ownership.getCurrentOwner("nested.plain.value")?.moduleID).toBe("mod1");
	});
});

const BASE = path.resolve("api_tests/api_test_symbol_unloaded");

describe.each(["async", "live"].flatMap((runtime) => [false, true].map((hooks) => ({ runtime, hooks }))))(
	"a load of a module's own Proxy ($runtime, hooks $hooks)",
	({ runtime, hooks }) => {
		const opened = [];
		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * How many of the fixture Proxy's traps have run once the module is loaded and nothing has read the Proxy.
		 * @param {"eager"|"lazy"} mode - The load mode.
		 * @returns {Promise<number>} The count.
		 */
		const trapsAtLoad = async (mode) => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(hooks ? { hook: { enabled: true } } : {}) });
			opened.push(api);
			// The log is the module's own array: reading it loads a lazy folder and runs none of the Proxy's traps.
			const log = await api.base.nested.log;
			return log.length;
		};

		// A plain import runs none of the Proxy's traps, and a load that reads nothing afterward runs none. Building the node over
		// the module's export reads the Proxy nine times in both modes (#1526): this row stays red until that is fixed, and fails
		// the run once it passes.
		it.fails("runs none of the Proxy's traps at load, eager or lazy, when nothing reads it afterward", async () => {
			expect(await trapsAtLoad("eager")).toBe(0);
			expect(await trapsAtLoad("lazy")).toBe(0);
		});

		it("runs as many of the Proxy's traps in an eager load as in a lazy one", async () => {
			const lazy = await trapsAtLoad("lazy");
			const eager = await trapsAtLoad("eager");
			expect(eager).toBe(lazy);
		});
	}
);
