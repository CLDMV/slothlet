/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/object-replace-member-deny.test.vitest.mjs
 *	@Date: 2026-12-18T01:08:25-08:00 (1797584905)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T03:08:30-08:00 (1797592110)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Replacing or removing an object is refused when a deny covers a member it would take over, whether
 * that member is data or an accessor (#1472). A member a proxy answers for stays as it was: no trap of a module's own
 * proxy runs in the write check, so replacing or removing a proxy under a deny on the accessor it answers is accepted.
 *
 * @description
 * Fixture `api_test_1472_object_replace`: `data.obj` is the issue's own shape (a file's default-export object holding a
 * data member `x`, a string-keyed accessor `sx`, and a Buffer member `buf`), `data.named` is the same exported by name,
 * and `data.inst` is a class instance holding own data members (`dx`, `list`) with an accessor `da` on its class.
 * `data.prox` is a transparent proxy over a plain object that answers an accessor `answered` from its own traps. `mod`
 * replaces and removes each of them, through `self` or through a node it kept; `friend` does the same unnamed by the
 * rules. A deny on a data member refuses the replacement and the removal already; the same on an accessor member, on
 * the instance's data members, and on the Buffer member, has to refuse them too, and the object stays as it was.
 * @module tests/vitests/suites/permissions/object-replace-member-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_1472_object_replace/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const OBJECTS = [
	{ name: "obj", data: "x", accessor: "sx" },
	{ name: "named", data: "y", accessor: "sy" },
	{ name: "inst", data: "dx", accessor: "da" }
];
const NODES = [
	{ name: "self", held: false },
	{ name: "a kept node", held: true }
];
const TARGETS = [
	{ label: "no suffix", target: "data.obj.buf" },
	{ label: "a :read deny", target: "data.obj.buf:read" }
];
const DENIED = "PERMISSION_DENIED";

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
	await api.data.obj;
	await api.data.named;
	await api.data.inst;
	await api.mod.capture();
	await api.friend.capture();
	return api;
}

const deny = (target) => [{ caller: "mod.**", target, effect: "deny" }];

/**
 * Whether the object named is still the one the fixture holds: its data member answers and no replacement took it.
 * @param {object} api - The api.
 * @param {string} name - Which one.
 * @param {string} data - Its data member.
 * @returns {Promise<boolean>} Whether it is unchanged.
 */
async function unchanged(api, name, data) {
	const held = api.data[name];
	if (held === undefined || held === null) return false;
	if (held.replaced !== undefined) return false;
	return (await held[data]) === 1 || (await held[data]) === 2;
}

describe.each(CONFIGS)("replacing an object under a member deny ($mode, $runtime)", (config) => {
	describe("controls", () => {
		it("with no rule, the module replaces the object", async () => {
			const api = await boot(config, []);
			expect(await answer(() => api.mod.swap("obj"))).toBe("accepted");
			expect(await api.data.obj.replaced).toBe(true);
		});

		it("with no rule, the module removes it", async () => {
			const api = await boot(config, []);
			expect(await answer(() => api.mod.drop("obj"))).toBe("accepted");
			expect(await api.data.obj).toBeUndefined();
		});

		it.each(OBJECTS)("a module the rule does not name replaces $name under a deny on its accessor", async (object) => {
			const api = await boot(config, deny(`data.${object.name}.${object.accessor}`));
			expect(await answer(() => api.friend.swap(object.name))).toBe("accepted");
			expect(await api.data[object.name].replaced).toBe(true);
		});
	});

	describe.each(OBJECTS)("$name under a deny on its data member", (object) => {
		it.each(NODES)("through $name, replacing is refused and the object stays", async (node) => {
			const api = await boot(config, deny(`data.${object.name}.${object.data}`));
			const got = await answer(() => api.mod.swap(object.name, node.held));
			expect([got, await unchanged(api, object.name, object.data)]).toEqual([DENIED, true]);
		});

		it.each(NODES)("through $name, removing is refused and the object stays", async (node) => {
			const api = await boot(config, deny(`data.${object.name}.${object.data}`));
			const got = await answer(() => api.mod.drop(object.name, node.held));
			expect([got, await unchanged(api, object.name, object.data)]).toEqual([DENIED, true]);
		});
	});

	describe.each(OBJECTS)("$name under a deny on its accessor", (object) => {
		it.each(NODES)("through $name, replacing is refused and the object stays", async (node) => {
			const api = await boot(config, deny(`data.${object.name}.${object.accessor}`));
			const got = await answer(() => api.mod.swap(object.name, node.held));
			expect([got, await unchanged(api, object.name, object.data)]).toEqual([DENIED, true]);
		});

		it.each(NODES)("through $name, removing is refused and the object stays", async (node) => {
			const api = await boot(config, deny(`data.${object.name}.${object.accessor}`));
			const got = await answer(() => api.mod.drop(object.name, node.held));
			expect([got, await unchanged(api, object.name, object.data)]).toEqual([DENIED, true]);
		});
	});

	describe("the Buffer member under a deny on it", () => {
		it.each(TARGETS)("through self, replacing is refused and the bytes stay ($label)", async ({ target }) => {
			const api = await boot(config, deny(target));
			const got = await answer(() => api.mod.swap("obj"));
			expect([got, await api.data.obj.x, Array.from(await api.data.obj.buf)]).toEqual([DENIED, 1, [1, 2, 3]]);
		});

		it.each(TARGETS)("through self, removing is refused and the bytes stay ($label)", async ({ target }) => {
			const api = await boot(config, deny(target));
			const got = await answer(() => api.mod.drop("obj"));
			expect([got, await api.data.obj.x, Array.from(await api.data.obj.buf)]).toEqual([DENIED, 1, [1, 2, 3]]);
		});
	});

	describe("a proxy answering an accessor", () => {
		it("with no rule, the module replaces it", async () => {
			const api = await boot(config, []);
			await api.data.prox;
			expect(await answer(() => api.mod.swap("prox"))).toBe("accepted");
			expect(await api.data.prox.replaced).toBe(true);
		});

		it.each(NODES)("under a deny on the accessor it answers, replacing is accepted", async (node) => {
			const api = await boot(config, deny("data.prox.answered"));
			await api.data.prox;
			const got = await answer(() => api.mod.swap("prox", node.held));
			expect(got).toBe("accepted");
			expect(await api.data.prox.replaced).toBe(true);
		});

		it.each(NODES)("under a deny on the accessor it answers, removing is accepted", async (node) => {
			const api = await boot(config, deny("data.prox.answered"));
			await api.data.prox;
			const got = await answer(() => api.mod.drop("prox", node.held));
			expect(got).toBe("accepted");
			expect(await api.data.prox).toBeUndefined();
		});
	});
});
