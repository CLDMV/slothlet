/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/setter-write-checks.test.vitest.mjs
 *	@Date: 2026-12-12T00:30:00-08:00 (1797064200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T08:57:40-08:00 (1797094660)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter a module's object holds runs only for a caller that may write to it and call it.
 *
 * @description
 * Fixture `api_test_setter_write_checks`: `data.gate` holds setters (a string-keyed one, a symbol-keyed one, one it inherits)
 * that change `data`'s own state; `user` writes to it in every way the language has (assignment, an object inheriting
 * from it, `Reflect.set` with a receiver of its own, `super`), through `self` or through a node it kept before the run;
 * `owner` defines a `late` accessor on it inside a run. A rule denying `user` the node refuses every one of them, the
 * setter never runs, and a module the rule does not name writes as before. A plain data member written through an object
 * inheriting from the node changes nothing of the node, so the rule leaves it alone.
 * @module tests/vitests/suites/permissions/setter-write-checks
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_setter_write_checks/api");
const OWN_TREE = resolve("api_tests/api_test_setter_write_checks/api/friend");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const WAYS = ["assign", "heir", "reflect", "super"];
const SETTERS = [
	{ key: "cs", name: "a string-keyed setter", exact: "data.gate.cs:write" },
	{ key: "sc", name: "a symbol-keyed setter", exact: null },
	{ key: "ps", name: "an inherited setter", exact: "data.gate.ps:write" }
];
const NODES = [
	{ name: "self", held: false },
	{ name: "a kept node", held: true }
];
const DENIED = "PERMISSION_DENIED";

/**
 * The places code runs in.
 * @type {Array<{name: string, run: function(object, function(): Promise<*>): Promise<*>}>}
 */
const PLACES = [
	{ name: "the instance", run: (api, fn) => fn(), instance: true },
	{ name: "a partial run", run: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn }) },
	{ name: "a full run", run: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }) },
	{
		name: "a nested full run",
		run: (api, fn) =>
			api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () => api.slothlet.context.scope({ context: {}, isolation: "full", fn })
			})
	},
	{
		name: "a full run with a tree of its own",
		run: (api, fn) =>
			api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					await api.slothlet.api.add("extra", OWN_TREE);
					return fn();
				}
			}),
		ownTree: true
	}
];

/**
 * What a write answers: its error's code, or `accepted`.
 * @param {function(): Promise<string>} fn - The write.
 * @returns {Promise<string>} The answer.
 */
async function answer(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Boot the fixture, with a rule or without, and load what the rows touch.
 * @param {object} config - The mode and the runtime.
 * @param {Array<object>|null} rules - The rules, or null for permissions off.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, rules) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(rules === null ? {} : { permissions: { mode: "on", policy: "allow", rules } })
	});
	instances.push(api);
	await api.data.gate;
	await api.user.capture();
	await api.friend.capture();
	return api;
}

const deny = (target) => [{ caller: "user.**", target, effect: "deny" }];

describe.each(CONFIGS)("a setter's write check ($mode, $runtime)", (config) => {
	describe("controls", () => {
		it("a module no rule names changes the module's state through an inheriting object", async () => {
			const api = await boot(config, deny("data.**:write"));
			await api.data.reset();
			expect(await answer(() => api.friend.go("heir", "cs", false))).toBe("accepted");
			expect(await api.data.state_()).toBe("CHANGED");
		});

		it("with no rule, the same write changes it", async () => {
			const api = await boot(config, []);
			await api.data.reset();
			expect(await answer(() => api.user.go("heir", "cs", false))).toBe("accepted");
			expect(await api.data.state_()).toBe("CHANGED");
		});

		it("a plain assignment on the instance is refused under the rule", async () => {
			const api = await boot(config, deny("data.**:write"));
			await api.data.reset();
			expect(await answer(() => api.user.go("assign", "cs", false))).toBe(DENIED);
			expect(await api.data.state_()).toBe("untouched");
		});

		it("a plain data member written through an object inheriting from the node is left alone by the rule", async () => {
			const api = await boot(config, deny("data.**:write"));
			expect(await answer(() => api.user.go("heir", "plain", false))).toBe("accepted");
			expect(
				await answer(() => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.go("heir", "plain", true) }))
			).toBe("accepted");
		});
	});

	describe.each(PLACES)("write refused in $name", (place) => {
		describe.each(SETTERS)("$name", (setter) => {
			describe.each(NODES)("through $name", (node) => {
				it.each(WAYS)("%s: refused under data.**:write, the setter does not run", async (way) => {
					const api = await boot(config, deny("data.**:write"));
					await api.data.reset();
					const got = await answer(() => place.run(api, () => api.user.go(way, setter.key, node.held)));
					expect([got, await api.data.state_()]).toEqual([DENIED, "untouched"]);
				});

				if (setter.exact !== null) {
					it.each(WAYS)("%s: refused under a rule on the member itself", async (way) => {
						const api = await boot(config, deny(setter.exact));
						await api.data.reset();
						const got = await answer(() => place.run(api, () => api.user.go(way, setter.key, node.held)));
						expect([got, await api.data.state_()]).toEqual([DENIED, "untouched"]);
					});
				}
			});
		});
	});

	describe.each(PLACES.filter((place) => !place.instance))("an accessor the run defined, in $name", (place) => {
		describe.each(["data.**", "data.**:call", "data.**:full", "data.**:write"])("under a rule on %s", (target) => {
			describe.each(NODES)("through $name", (node) => {
				it.each(["heir", "reflect", "super"])("%s: refused, the setter does not run", async (way) => {
					const api = await boot(config, deny(target));
					await api.owner.reset();
					const got = await answer(() =>
						place.run(api, async () => {
							await api.owner.define();
							return api.user.go(way, "late", node.held);
						})
					);
					expect([got, await api.owner.state_()]).toEqual([DENIED, "untouched"]);
				});
			});
		});

		it("the module that is not named runs it on the object that inherits", async () => {
			const api = await boot(config, deny("data.**:write"));
			await api.owner.reset();
			const got = await answer(() =>
				place.run(api, async () => {
					await api.owner.define();
					return api.friend.go("heir", "late", false);
				})
			);
			expect([got, await api.owner.state_()]).toEqual(["accepted", "CHANGED"]);
		});
	});
});
