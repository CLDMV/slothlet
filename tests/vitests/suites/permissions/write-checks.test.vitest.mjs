/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-checks.test.vitest.mjs
 *	@Date: 2026-12-13T01:04:42-08:00 (1797152682)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T01:54:49-08:00 (1797155689)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write the rules refuse leaves the member it named in place, and a deny on an accessor or on an
 * object covers the writes its hold takes over (#1391, with the write-coverage follow-ups of #1361).
 *
 * @description
 * Fixture `api_test_write_checks`: `data.obj` (a data member and an accessor), `inst` (a class instance holding both),
 * `data.config` (a data object a module owns). The writer module `act` owns none of them; each row denies it one path
 * and checks the write the deny must stop. Three gaps, each with its control row: a delete the rules refuse used to
 * take the member anyway (#1391); replacing the object that holds a denied accessor used to go through, and so did
 * replacing an instance past a deny on a data member of it; a `:write` deny on an object used not to cover the
 * writes to its members, where a `.**:write` deny does. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/write-checks
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");
const DENIED = "PERMISSION_DENIED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("the write checks the rules run > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with one deny rule for the writer, and load every node.
	 * @param {string} target - The denied path.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (target) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target, effect: "deny" }] }
		});
		await api.data.obj.x;
		await api.data.inst.x;
		await api.data.config.a;
		await api.mod.act;
		return api;
	};

	it("a delete the rules refuse leaves the member it named: a :call deny on the object (#1391)", async () => {
		await boot("data.obj:call");
		expect(await api.mod.act.del("sx")).toBe(DENIED);
		// The data member beside it is not the accessor: its delete is a write to its own path, which the :call
		// deny on the object does not gate, so it answers as it would with no rule on the accessor at all.
		expect(await api.mod.act.del("x")).toBe("ok");
		expect(Reflect.ownKeys(api.data.obj)).toContain("sx");
		expect(Reflect.ownKeys(api.data.obj)).not.toContain("x");
		expect(api.data.obj.sx).toBe(1);
	});

	it("a delete the rules refuse leaves the member it named: a deny on the member's own path (#1391)", async () => {
		await boot("data.obj.sx");
		expect(await api.mod.act.del("sx")).toBe(DENIED);
		expect(Reflect.ownKeys(api.data.obj)).toContain("sx");
		expect(api.data.obj.sx).toBe(1);
	});

	it("replacing the object that holds a denied accessor is refused", async () => {
		await boot("data.obj.sx");
		expect(await api.mod.act.replace("obj", { replaced: true })).toBe(DENIED);
		expect(api.data.obj.replaced).toBe(undefined);
		expect(api.data.obj.sx).toBe(1);
	});

	it("replacing an instance past a deny on a data member of it is refused", async () => {
		await boot("data.inst.x");
		expect(await api.mod.act.replace("inst", { replaced: true })).toBe(DENIED);
		expect(api.data.inst.replaced).toBe(undefined);
		expect(api.data.inst.x).toBe(1);
	});

	it("a :write deny on an object covers the writes to its members: assignment", async () => {
		await boot("data.config:write");
		expect(await api.mod.act.writeConfig("assign")).toBe(DENIED);
		expect(api.data.config.a).toBe(1);
	});

	it("a :write deny on an object covers the writes to its members: definition", async () => {
		await boot("data.config:write");
		expect(await api.mod.act.writeConfig("define")).toBe(DENIED);
		expect(api.data.config.a).toBe(1);
	});

	it("a control: a :write deny on the member's own path refuses the write", async () => {
		await boot("data.config.a:write");
		expect(await api.mod.act.writeConfig("assign")).toBe(DENIED);
		expect(api.data.config.a).toBe(1);
	});

	it("a control: a .**:write deny on the object covers the writes to its members", async () => {
		await boot("data.config.**:write");
		expect(await api.mod.act.writeConfig("assign")).toBe(DENIED);
		expect(api.data.config.a).toBe(1);
	});
});
