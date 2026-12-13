/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-description.test.vitest.mjs
 *	@Date: 2026-12-13T01:43:34-08:00 (1797155014)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T01:54:50-08:00 (1797155690)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter a description hands out is held to the module that took it, as the same assignment through
 * `self` is, whoever runs it later.
 *
 * @description
 * Fixture `api_test_write_checks`: `data.obj` holds a data member and an accessor (`sx`). The guest module `other`
 * owns none of the fixture; with no rules at all, every write it makes through `self` is refused as not its own —
 * but taking `sx`'s set half from `Object.getOwnPropertyDescriptor` and running it changed the holder: the half
 * ran as the module the node belongs to, and no check of who took it or what the run may write stood between. The
 * rows hold the taken half to the taker (its write rules and ownership, as an assignment is), to a `:write` deny
 * on the member, and to the taker when the host runs the half it handed on; the owner and a granted taker still
 * run it. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/write-description
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");
const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("the setter a description hands out > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with the given rules, mount the guest module beside the fixture's tree (a base-loaded module
	 * owns the whole tree, and the rows need a taker that owns none of it), and load the accessor's node and both
	 * modules.
	 * @param {Array<{caller: string, target: string, effect: string}>} rules - The permission rules.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (rules) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.slothlet.api.add("other", resolve("api_tests/api_test_write_checks-guest"));
		await api.data.obj.x;
		await api.mod.act;
		await api.other.acts;
		return api;
	};

	it("a setter the description hands out is held to the module that took it", async () => {
		await boot([]);
		expect(await api.other.acts.takeSet()).toBe(NOT_OWNED);
		expect(api.data.obj.store).toBe(undefined);
		expect(api.data.obj.sx).toBe(1);
	});

	it("a control: the same module's assignment is refused as it is not its own", async () => {
		await boot([]);
		expect(await api.other.acts.direct()).toBe(NOT_OWNED);
		expect(api.data.obj.store).toBe(undefined);
	});

	it("a :write deny on the member refuses the taken setter", async () => {
		await boot([
			{ caller: "other.**", target: "data.**:write", effect: "allow" },
			{ caller: "other.**", target: "data.obj.sx:write", effect: "deny" }
		]);
		expect(await api.other.acts.takeSet()).toBe(DENIED);
		expect(api.data.obj.store).toBe(undefined);
	});

	it("a setter handed on is held to the taker when the host runs it", async () => {
		await boot([]);
		const half = await api.other.acts.setHalf();
		let said;
		try {
			half.call(api.data.obj, 5);
			said = "ok";
		} catch (error) {
			said = error?.code ?? "threw";
		}
		expect(said).toBe(NOT_OWNED);
		expect(api.data.obj.store).toBe(undefined);
	});

	it("a control: the owner runs the setter it took", async () => {
		await boot([]);
		expect(await api.mod.act.takeSet()).toBe("ok");
		expect(api.data.obj.store).toBe(5);
	});

	it("a control: a grant to the taker lets the taken setter run", async () => {
		await boot([{ caller: "other.**", target: "data.**:write", effect: "allow" }]);
		expect(await api.other.acts.takeSet()).toBe("ok");
		expect(api.data.obj.store).toBe(5);
	});
});
