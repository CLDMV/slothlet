/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/root-accessor-api-view.test.vitest.mjs
 *	@Date: 2026-12-25T09:00:00-08:00 (1798218000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T15:51:26-08:00 (1798242686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `api` that `self.slothlet.diag.api()` hands a module answers for a root accessor as `self` does;
 * describing a root accessor announces no denial, the call of a half does; and a definition that fixes a root accessor
 * non-configurable is refused while the permission system is on whether it names a getter or a setter (#1921, #1793).
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The fixture's api folder, the base the instances load. */
const BASE = resolve("api_tests/api_test_1921_root_accessor/api");

/** Everything allowed to `reader`, then what a row takes away. */
const readerRules = (...denies) => [
	{ caller: "reader.**", target: "**", effect: "allow" },
	...denies.map((target) => ({ caller: "reader.**", target, effect: "deny" }))
];

/** The ways the host holds the root and its accessor. */
const STATES = [
	["open", () => {}],
	["closed to new members", (api) => Object.preventExtensions(api)],
	["sealed", (api) => Object.seal(api)],
	["frozen", (api) => Object.freeze(api)],
	["fixed in two steps", (api) => Object.defineProperty(api, "acc", { configurable: false })]
];

describe.each(getMatrixConfigs({}))("a root accessor through the api of diag.api() — $name", ({ config }) => {
	let api;
	let ran;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the instance, define the accessor under `key`, and put the root in the state given.
	 * @param {object[]} rules - The permission rules.
	 * @param {function(object): void} [hold] - Puts the root in its state.
	 * @param {string|symbol} [key] - The accessor's key.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(rules, hold = () => {}, key = "acc") {
		ran = { get: 0, set: 0 };
		api = await slothlet({ base: BASE, silent: true, diagnostics: true, ...config, permissions: { policy: "deny", rules } });
		await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
		Object.defineProperty(api, key, {
			get: () => {
				ran.get++;
				return "G";
			},
			set: () => {
				ran.set++;
			},
			enumerable: true,
			configurable: true
		});
		hold(api);
		return api;
	}

	describe.each(STATES)("on a root %s", (state, hold) => {
		it("a reader refused the member runs neither half from that api, as from self", async () => {
			await load(readerRules("acc"), hold);
			const self = await api.reader.halvesOf("self");
			const diag = await api.reader.halvesOf("diag");
			expect(diag).toEqual(self);
			expect([diag.get, diag.set]).not.toContain("ran");
			expect(ran).toEqual({ get: 0, set: 0 });
		});

		it("a reader refused only the write lists the member there and runs only the getter", async () => {
			await load(readerRules("acc:write"), hold);
			const self = await api.reader.listingOf("self");
			const diag = await api.reader.listingOf("diag");
			expect(diag).toEqual(self);
			expect([diag.keys, diag.spread, diag.forIn, diag.hasOwn]).toEqual(["true", "true", "true", "true"]);
			const halves = await api.reader.halvesOf("diag");
			expect(halves.get).toBe("ran");
			expect(halves.set).not.toBe("ran");
			expect(await api.reader.assignThroughDiag()).toBe("PERMISSION_DENIED");
			expect(ran.set).toBe(0);
		});

		it("describing and listing announce no denial of a write nobody made", async () => {
			await load(readerRules("acc:write"), hold);
			const denied = [];
			api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
			await api.reader.listingOf("self");
			await api.reader.listingOf("diag");
			expect(denied.filter((target) => target.startsWith("acc"))).toEqual([]);
		});
	});

	it.each([
		["sealed", (held) => Object.seal(held)],
		["frozen", (held) => Object.freeze(held)]
	])("the description of a %s root's accessor given back is taken, as in plain JavaScript", async (state, hold) => {
		await load([...readerRules(), { caller: "reader.**", target: "acc:write", effect: "allow" }], hold);
		const held = Object.getOwnPropertyDescriptor(api, "acc");
		expect(await api.reader.defineAsDescribed("self")).toBe("ok");
		expect(await api.reader.defineAsDescribed("diag")).toBe("ok");
		expect(Object.getOwnPropertyDescriptor(api, "acc")).toEqual(held);
	});

	it("the call of a refused half announces the denial", async () => {
		await load(readerRules("acc:write"), (held) => Object.seal(held));
		const denied = [];
		api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
		expect((await api.reader.halvesOf("self")).set).toBe("PERMISSION_DENIED");
		expect(denied.filter((target) => target.startsWith("acc"))).toEqual(["acc:write"]);
	});

	it("one description on an open root decides each half once", async () => {
		let asked = 0;
		const condition = () => {
			asked++;
			return true;
		};
		await load([
			{ caller: "reader.**", target: "**", effect: "allow" },
			{ caller: "reader.**", target: "acc", effect: "deny", condition }
		]);
		asked = 0;
		await api.reader.hasOwnAcc();
		// Once for the getter, and once for the setter: `reader` is of the base module, which owns the root, so its write
		// is held to the read of the member, and the rule that takes the read away refuses the write too.
		expect(asked).toBe(2);
	});

	it("a reader refused the read lists the member of a sealed root without announcing anything", async () => {
		await load(readerRules("acc"), (held) => Object.seal(held));
		const denied = [];
		api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
		const described = await api.reader.halvesOf("self");
		expect([described.get, described.set]).not.toContain("ran");
		denied.length = 0;
		await api.reader.describeOnly();
		expect(denied.filter((target) => target.startsWith("acc"))).toEqual([]);
	});

	it("an api kept before the root is sealed answers as self does after it", async () => {
		await load(readerRules("acc"));
		await api.reader.keepDiagApi();
		Object.freeze(api);
		expect(await api.reader.halvesOf("kept")).toEqual(await api.reader.halvesOf("self"));
		expect(await api.reader.listingOf("kept")).toEqual(await api.reader.listingOf("self"));
		expect(ran).toEqual({ get: 0, set: 0 });
	});

	it.each(["full", "partial"])("a refused write in a %s run nested in another answers the write check's code", async (isolation) => {
		await load(readerRules("acc:write"));
		expect(await api.reader.assignInNestedRun(isolation)).toBe("PERMISSION_DENIED");
		expect(ran.set).toBe(0);
	});

	it.each(["full", "partial"])("in a %s run the api of diag.api() still refuses", async (isolation) => {
		await load(readerRules("acc"), (held) => Object.seal(held));
		const halves = await api.slothlet.context.scope({ context: {}, isolation, fn: () => api.reader.halvesOf("diag") });
		expect([halves.get, halves.set]).not.toContain("ran");
		expect(ran).toEqual({ get: 0, set: 0 });
	});

	it("a symbol-keyed accessor of a sealed root is answered the same way", async () => {
		await load(readerRules("Symbol(sym-acc)"), (held) => Object.seal(held), Symbol.for("sym-acc"));
		const halves = await api.reader.halvesOf("diag", "sym-acc");
		expect(halves).toEqual(await api.reader.halvesOf("self", "sym-acc"));
		// The read is refused by the symbol's name. A write under a symbol key is judged as a write at the root, which the
		// reader holds, so the setter runs: once through each surface.
		expect(halves.get).toBe("PERMISSION_DENIED");
		expect(ran).toEqual({ get: 0, set: 2 });
	});

	it.each(["off", "disabled"])(
		"with permissions %s a module defines a fixed accessor through that api, as in plain JavaScript",
		async (mode) => {
			api = await slothlet({ base: BASE, silent: true, diagnostics: true, ...config, permissions: { mode } });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			const answer = { defined: "ok", listed: true, own: true };
			expect(await api.reader.defineFixedThroughDiag({ get: () => "G", set: () => {} })).toEqual(answer);
			expect(Object.getOwnPropertyDescriptor(api, "pinned").configurable).toBe(false);
		}
	);

	describe("a definition that fixes a root accessor is refused with permissions on", () => {
		const getter = () => "G";

		it.each([
			["a getter, configurable: false", { get: getter, configurable: false }],
			["a getter, configurable omitted", { get: getter }],
			["a setter, configurable: false", { set: () => {}, configurable: false }]
		])("%s", async (label, descriptor) => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "allow" } });
			expect(() => Object.defineProperty(api, "fixedAcc", descriptor)).toThrow(
				expect.objectContaining({ code: "PERMISSION_MEMBER_FIXED_ACCESSOR" })
			);
			expect(Object.hasOwn(api, "fixedAcc")).toBe(false);
		});

		it("naming the getter again while fixing an existing accessor is refused", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "allow" } });
			Object.defineProperty(api, "acc", { get: getter, configurable: true });
			expect(() => Object.defineProperty(api, "acc", { get: getter, configurable: false })).toThrow(
				expect.objectContaining({ code: "PERMISSION_MEMBER_FIXED_ACCESSOR" })
			);
		});

		it("configurable: false alone on an existing getter-only accessor still works", async () => {
			api = await slothlet({ base: BASE, silent: true, ...config, permissions: { policy: "allow" } });
			Object.defineProperty(api, "acc", { get: getter, configurable: true });
			Object.defineProperty(api, "acc", { configurable: false });
			expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(getter);
		});
	});
});
