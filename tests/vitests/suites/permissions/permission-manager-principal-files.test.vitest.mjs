/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permission-manager-principal-files.test.vitest.mjs
 *	@Date: 2026-09-26T22:18:59-07:00 (1790486339)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T22:12:09-08:00 (1797833529)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a path puts to sleep only the principals registered by the files it reads again (#1449).
 *
 * @description
 * Driven directly on the manager. A principal whose file the reload reads again sleeps; one registered by another file stays;
 * one whose file is not known stays too, as an event listener of an unknown file does. A reload with no file set puts every
 * principal of the module to sleep.
 *
 * @module tests/vitests/suites/permissions/permission-manager-principal-files
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { PermissionManager } from "#handlers/permission-manager";
import { SlothletError } from "@cldmv/slothlet/errors";

const CALLER = "client.app.files";
const TARGET = "project.files.list";

describe("PermissionManager > principals and the files a reload reads (#1449)", () => {
	let manager = null;

	afterEach(async () => {
		if (manager) await manager.shutdown();
		manager = null;
	});

	/**
	 * A manager with a rule requiring each of three principals of one module, owned by files `/a.mjs`, `/b.mjs` and none.
	 * @returns {PermissionManager} The manager.
	 */
	const build = () => {
		const rules = ["pa", "pb", "pu"].map((name) => ({
			caller: "client.**",
			target: `${TARGET}.${name}`,
			effect: "allow",
			requires: [name]
		}));
		const made = new PermissionManager({
			config: { permissions: { mode: true, policy: "deny", rules } },
			handlers: {},
			debug: vi.fn(),
			SlothletError
		});
		made.registerPrincipal("pa", { key: () => 1, resolve: () => ({}) }, "mod-1", null, "/a.mjs");
		made.registerPrincipal("pb", { key: () => 1, resolve: () => ({}) }, "mod-1", null, "/b.mjs");
		made.registerPrincipal("pu", { key: () => 1, resolve: () => ({}) }, "mod-1", null, null);
		return made;
	};

	/**
	 * Which of the principals a call to each of them would resolve (the ones not asleep).
	 * @returns {string[]} Names.
	 */
	const awake = () => ["pa", "pb", "pu"].filter((name) => manager.stalePrincipals(CALLER, `${TARGET}.${name}`, null, null, {}).length > 0);

	it("a reload of files puts to sleep the principals of those files only", () => {
		manager = build();
		expect(awake()).toEqual(["pa", "pb", "pu"]);
		manager.onModuleReloaded("mod-1", new Set(["/a.mjs"]));
		expect(awake()).toEqual(["pb", "pu"]);
	});

	it("a principal whose file is not known is kept, as a listener of an unknown file is", () => {
		manager = build();
		manager.onModuleReloaded("mod-1", new Set(["/a.mjs", "/b.mjs"]));
		expect(awake()).toEqual(["pu"]);
	});

	it("a reload of the whole module puts every principal of it to sleep", () => {
		manager = build();
		manager.onModuleReloaded("mod-1");
		expect(awake()).toEqual([]);
	});
});
