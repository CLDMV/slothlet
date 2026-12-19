/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-placed-delete.test.vitest.mjs
 *	@Date: 2026-12-19T13:39:38-08:00 (1797716378)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:08:55-08:00 (1797718135)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which root member deletes announce `impl:removed` around added modules (#1717).
 * @description
 * A delete of a key an add placed (the key an add at the root put on the root, a versioned add's version tag) announces
 * nothing until the mount-delete refusal lands (#1719). A member put on the root at runtime is announced when it is
 * deleted, whatever it holds and whoever made it: the host's alias of an added node, and a member an added module's own
 * code created through `self`. A host member at the key of a removed add is announced too. Eager and lazy, async
 * and live, permissions off and on.
 *
 * Fixtures: `api_tests/api_test_root_placement` (`base/`, `other/`, and `ext/maker.mjs`, whose `make()` puts
 * `self.made` on the root and whose `box` is a data object to alias).
 *
 * @module tests/vitests/suites/root-placement/root-placement-placed-delete
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(MATRIX)("root member deletes around adds — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the base, add `ext`, and record every runtime `impl:*` event from then on.
	 * @returns {Promise<{events: Array<{event: string, path: Array<string>, module: string|null}>, extID: string}>} The
	 *   record and the `ext` add's module id.
	 */
	async function load() {
		const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
		// The added module may write `made` on the root: with no rule, the ownership rule keeps it under its own mount.
		if (permissions === "on")
			config.permissions = { mode: "on", policy: "allow", rules: [{ caller: "ext.**", target: "made:write", effect: "allow" }] };
		api = await slothlet(config);
		const extID = await api.slothlet.api.add("ext", path.join(FIXTURE, "ext"));
		const events = [];
		for (const event of ["impl:created", "impl:changed", "impl:removed"])
			api.slothlet.lifecycle.on(event, (data) => {
				if (data.source === "runtime") events.push({ event, path: data.path, module: data.module });
			});
		return { events, extID };
	}

	const removals = (events) => events.filter(({ event }) => event === "impl:removed").map(({ path: at }) => at);

	it("the host's alias of an added node is announced when it is deleted", async () => {
		const { events } = await load();
		api.alias = api.ext.maker.box;
		expect(delete api.alias).toBe(true);
		expect("alias" in api).toBe(false);
		expect(events.map(({ event, path: at }) => ({ event, path: at }))).toEqual([
			{ event: "impl:created", path: ["alias"] },
			{ event: "impl:removed", path: ["alias"] }
		]);
	});

	it("the host's alias of an added module's mount is announced when it is deleted, and the mount stays", async () => {
		const { events } = await load();
		api.alias2 = api.ext;
		expect(delete api.alias2).toBe(true);
		expect("alias2" in api).toBe(false);
		expect(typeof api.ext.maker.make).toBe("function");
		expect(events.map(({ event, path: at }) => ({ event, path: at }))).toEqual([
			{ event: "impl:created", path: ["alias2"] },
			{ event: "impl:removed", path: ["alias2"] }
		]);
	});

	it("a member an added module's code created is announced when it is deleted", async () => {
		const { events, extID } = await load();
		expect(await api.ext.maker.make()).toBe("done");
		expect(api.made.v).toBe(1);
		expect(delete api.made).toBe(true);
		expect("made" in api).toBe(false);
		expect(events).toEqual([
			{ event: "impl:created", path: ["made"], module: extID },
			{ event: "impl:removed", path: ["made"], module: extID }
		]);
	});

	it("a key an add at the root placed and a versioned add's tag stay silent, beside host members that fire", async () => {
		const { events } = await load();
		await api.slothlet.api.add("", { exports: { rootping: () => "rp" } });
		await api.slothlet.api.add("authv", path.join(FIXTURE, "other"), { version: { tag: "v1" } });
		api.alias = api.ext.maker.box;
		events.length = 0;
		expect(delete api.rootping).toBe(true);
		expect(delete api.v1).toBe(true);
		expect(delete api.alias).toBe(true);
		expect(removals(events)).toEqual([["alias"]]);
	});

	it("a host member at the key of a removed add is announced when it is deleted", async () => {
		const { events } = await load();
		await api.slothlet.api.add("gonemount", path.join(FIXTURE, "other2"));
		await api.slothlet.api.remove("gonemount");
		expect("gonemount" in api).toBe(false);
		api.gonemount = { v: 2 };
		events.length = 0;
		expect(delete api.gonemount).toBe(true);
		expect(removals(events)).toEqual([["gonemount"]]);
	});
});
