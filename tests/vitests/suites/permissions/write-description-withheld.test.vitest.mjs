/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-description-withheld.test.vitest.mjs
 *	@Date: 2026-12-13T06:22:20-08:00 (1797171740)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T06:22:20-08:00 (1797171740)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor the reader is denied is left out of the description it is handed, as it is left out of
 * the key list, and `__lookupGetter__`/`__lookupSetter__` answer it the same way.
 *
 * @description
 * Fixture `api_test_write_checks`: `data.obj` holds a data member and an accessor (`sx`). `Object.keys` and
 * `getOwnPropertyDescriptors` already leave a denied accessor out of a listing, but the single
 * `getOwnPropertyDescriptor` described it all the same, and `__lookupGetter__`/`__lookupSetter__` handed the raw
 * halves out — a reader denied the member could take its code and run it. The rows hold the description to the
 * same decision the listing makes: a reader the member's read or call refuses gets no description and no raw half,
 * while the owner and the host still do. A `:write` deny takes the write only, so the description stands and the
 * taken set half answers to the taker as before. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/write-description-withheld
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");
const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("an accessor the reader is denied is withheld > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with the given rules, mount the guest module beside the fixture's tree (a base-loaded module
	 * owns the whole tree, and the rows need a reader that owns none of it), and load the accessor's node and both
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

	it("a reader denied the member gets no description of it", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx", effect: "deny" }]);
		expect(Object.getOwnPropertyDescriptor(api.data.obj, "sx")).toBe(undefined);
		expect(await api.other.acts.readSx()).toBe(DENIED);
	});

	it("a :call deny on the member leaves it out too, a :write deny describes it still", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx:call", effect: "deny" }]);
		expect(Object.getOwnPropertyDescriptor(api.data.obj, "sx")).toBe(undefined);
		await api.shutdown();
		await boot([{ caller: "other.**", target: "data.obj.sx:write", effect: "deny" }]);
		const described = Object.getOwnPropertyDescriptor(api.data.obj, "sx");
		expect(typeof described.get).toBe("function");
		expect(typeof described.set).toBe("function");
	});

	it("a control: the owner and the host are described the accessor", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx", effect: "deny" }]);
		const owned = Object.getOwnPropertyDescriptor(api.data.obj, "sx");
		expect(typeof owned.get).toBe("function");
		expect(typeof owned.set).toBe("function");
		expect(await api.mod.act.readSx()).toBe(1);
		expect(api.data.obj.sx).toBe(1);
	});

	it("a listing leaves the denied accessor out already", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx", effect: "deny" }]);
		expect(Object.keys(api.data.obj)).toEqual(["x", "store"]);
		expect(Object.getOwnPropertyDescriptor(Object.getOwnPropertyDescriptors(api.data.obj), "sx")).toBe(undefined);
	});

	it("__lookupGetter__ answers the denied accessor nothing", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx", effect: "deny" }]);
		expect(api.other.acts.lookupGet()).toBe(undefined);
	});

	it("__lookupSetter__'s half answers the denied reader nothing to run", async () => {
		await boot([{ caller: "other.**", target: "data.obj.sx", effect: "deny" }]);
		expect(await api.other.acts.takeLookupSet()).toBe("none");
		expect(api.data.obj.store).toBe(undefined);
	});
});
