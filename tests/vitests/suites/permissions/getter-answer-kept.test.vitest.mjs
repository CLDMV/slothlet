/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-answer-kept.test.vitest.mjs
 *	@Date: 2026-12-20T00:17:50-08:00 (1797754670)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:31:21-08:00 (1797759081)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter's answer and the data member holding the same object, read as plain JavaScript reads them
 * (#1469), in the cases where the object at the path changes: a node the module kept reads its own object inside every
 * kind of run as outside one, a data member the module's own code reassigned is held to the rules of its path, two
 * instances reading the same shared object each gate the functions it holds, and a reload answers the module's current
 * state. Also the reads earlier rounds fixed: a read through a run that borrows the key or has a tree of its own, a write
 * through a getter of an object assigned through the api, and an element of a module's Proxy array, which runs the
 * Proxy's traps exactly as plain JavaScript does.
 * @module tests/vitests/suites/permissions/getter-answer-kept
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_answer_twin");
const EXTRA = path.join(FIXTURE, "extra");

/** The record the fixture's modules share (see the fixture's `lib/state.mjs`). */
const state = () => globalThis[Symbol.for("slothlet.test.getterAnswerTwin")];

/**
 * Load the base, `ns` and `user`, with both twins of the swinging member back on their first object.
 * @param {object} config - The matrix configuration.
 * @param {object} [permissions={}] - The permission settings.
 * @returns {Promise<object>} The composed api.
 */
async function load(config, permissions = {}) {
	const shared = state();
	if (shared) {
		shared.swing = { s: "value" };
		shared.dswing = { s: "value" };
		shared.keptN = null;
		shared.keptD = null;
		shared.keptModule = null;
	}
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
	await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
	await api.slothlet.api.add("rl", path.join(FIXTURE, "rl"), { id: "rl" });
	await api.user.reset();
	return api;
}

/** Permission settings with the system on and no rules. */
const ON = { mode: "on", policy: "allow", rules: [] };

/**
 * Permission settings denying `user` the targets.
 * @param {...string} targets - The targets.
 * @returns {object} The settings.
 */
const deny = (...targets) => ({
	mode: "on",
	policy: "allow",
	rules: targets.map((target) => ({ caller: "user.**", target, effect: "deny" }))
});

/** The permission settings the rows run under, with whether they deny the twins' members. */
const PERMISSIONS = [
	["permissions off", {}, false],
	["permissions on", ON, false],
	["a deny on both twins' members", deny("ns.swing.**", "ns.dswing.**"), true]
];

/**
 * Where code runs: outside any run, inside a run with no tree of its own, inside a run that has one, and inside a run
 * that has one and borrows `ns` and `user` from the tree it started on.
 * @type {Array<[string, function(object, function(): *): Promise<*>]>}
 */
const CONTEXTS = [
	["outside a run", async (_api, fn) => fn()],
	["inside a snapshot run", (api, fn) => api.slothlet.context.run({}, fn)],
	[
		"inside a run with a tree of its own",
		(api, fn) =>
			api.slothlet.context.run.self({}, async () => {
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn();
			})
	],
	[
		"inside a run that borrows the key",
		async (api, fn) => {
			const before = setTreeBorrow(true);
			try {
				return await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					borrowKeys(view, ["ns", "user"]);
					return fn();
				});
			} finally {
				setTreeBorrow(before);
			}
		}
	]
];

const DENIED = { error: "PERMISSION_DENIED" };

describe.each(getMatrixConfigs({}))("getter answer kept: a node the module kept > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	for (const [context, within] of CONTEXTS) {
		it.each(PERMISSIONS)(
			`${context}, a kept node reads its own object after the path moves on, under %s`,
			async (_label, permissions, denied) => {
				api = await load(config, permissions);
				await api.user.keepBoth();
				await api.user.moveBoth();
				// Plain JS: each kept object still holds "value", whatever the path holds now.
				const expected = denied ? DENIED : { value: "value" };
				expect(await within(api, () => api.user.readKeptBoth())).toEqual({ n: expected, d: expected });
			}
		);

		it.each(PERMISSIONS)(
			`${context}, a kept node reads its own object while the path still holds it, under %s`,
			async (_label, permissions, denied) => {
				api = await load(config, permissions);
				await api.user.keepBoth();
				const expected = denied ? DENIED : { value: "value" };
				expect(await within(api, () => api.user.readKeptBoth())).toEqual({ n: expected, d: expected });
			}
		);

		it.each(PERMISSIONS)(`${context}, a fresh read answers the path's new object, under %s`, async (_label, permissions, denied) => {
			api = await load(config, permissions);
			await api.user.keepBoth();
			await api.user.moveBoth();
			const expected = denied ? DENIED : { value: "next" };
			expect(await within(api, () => api.user.readFreshBoth())).toEqual({ n: expected, d: expected });
		});

		it.each(PERMISSIONS)(
			`${context}, a fresh read of a member never read before it moved answers its new object, under %s`,
			async (_label, permissions, denied) => {
				api = await load(config, permissions);
				await api.user.moveBoth();
				const expected = denied ? DENIED : { value: "next" };
				expect(await within(api, () => api.user.readFreshBoth())).toEqual({ n: expected, d: expected });
			}
		);

		it.each(PERMISSIONS)(
			`${context}, a read through the module's kept node answers the path's new object, under %s`,
			async (_label, permissions, denied) => {
				api = await load(config, permissions);
				await api.user.keepModule();
				await api.user.keepBoth();
				await api.user.moveBoth();
				const expected = denied ? DENIED : { value: "next" };
				expect(await within(api, () => api.user.readThroughKeptModule())).toEqual({ n: expected, d: expected });
			}
		);

		it(`${context}, a deny on both twins' members added after the move holds for the new objects`, async () => {
			api = await load(config, ON);
			await api.user.keepModule();
			await api.user.keepBoth();
			await api.user.moveBoth();
			api.slothlet.permissions.rules.add({ caller: "user.**", target: "ns.swing.**", effect: "deny" });
			api.slothlet.permissions.rules.add({ caller: "user.**", target: "ns.dswing.**", effect: "deny" });
			expect(await within(api, () => api.user.readFreshBoth())).toEqual({ n: DENIED, d: DENIED });
			expect(await within(api, () => api.user.readThroughKeptModule())).toEqual({ n: DENIED, d: DENIED });
			expect(await within(api, () => api.user.readKeptBoth())).toEqual({ n: DENIED, d: DENIED });
		});
	}
});

describe.each(getMatrixConfigs({}))("getter answer kept: two instances sharing an object > Config: $name", ({ config }) => {
	const open = [];

	afterEach(async () => {
		for (const api of open.splice(0)) await api.shutdown();
	});

	it.each([
		["a deny on the function's path", (key) => `ns.${key}sh.fn`],
		["a deny on everything below the member", (key) => `ns.${key}sh.**`]
	])("gates the function a shared answer holds in the instance with %s, before and after the other shuts down", async (_label, forKey) => {
		const answers = {};
		for (const key of ["d", "n"]) {
			const first = await load(config);
			open.push(first);
			expect(await first.user.touchShared(key)).toEqual({ value: "object" });
			expect(await first.user.callShared(key)).toEqual({
				raw: { value: "called" },
				callback: { value: "called" },
				api: { value: "called" }
			});
			const second = await load(config, deny(forKey(key)));
			open.push(second);
			expect(await second.user.touchShared(key)).toEqual({ value: "object" });
			const before = await second.user.callShared(key);
			await first.shutdown();
			open.splice(open.indexOf(first), 1);
			const after = await second.user.callShared(key);
			answers[key] = { before, after };
			await second.shutdown();
			open.splice(open.indexOf(second), 1);
		}
		const denied = { raw: DENIED, callback: DENIED, api: DENIED };
		expect(answers.d).toEqual({ before: denied, after: denied });
		expect(answers.n).toEqual(answers.d);
	});

	it("answers the function a shared answer holds as the data member's in two instances, one denying it and one with no rules", async () => {
		const answers = {};
		for (const key of ["d", "n"]) {
			const denying = await load(config, deny(`ns.${key}sh.**`));
			open.push(denying);
			await denying.user.touchShared(key);
			const free = await load(config, ON);
			open.push(free);
			await free.user.touchShared(key);
			answers[key] = { free: await free.user.callShared(key), denying: await denying.user.callShared(key) };
			for (const api of open.splice(0)) await api.shutdown();
		}
		const allowed = { raw: { value: "called" }, callback: { value: "called" }, api: { value: "called" } };
		expect(answers.d.free).toEqual(allowed);
		expect(answers.n).toEqual(answers.d);
	});
});

describe.each(getMatrixConfigs({}))("getter answer kept: a reload of the module > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	const reload = () => api.slothlet.api.reload("rl");

	it.each([
		["permissions off", {}],
		["permissions on", ON]
	])("answers the module's current state after a reload that follows a read and a move, under %s", async (_label, permissions) => {
		api = await load(config, permissions);
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "value" }, d: { value: "value" } });
		await api.user.moveBoth("rl");
		await reload();
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "next" }, d: { value: "next" } });
	});

	it.each([
		["permissions off", {}],
		["permissions on", ON]
	])("answers the module's current state after a reload that follows a move only, under %s", async (_label, permissions) => {
		api = await load(config, permissions);
		await api.user.moveBoth("rl");
		await reload();
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "next" }, d: { value: "next" } });
	});

	it.each([
		["permissions off", {}],
		["permissions on", ON]
	])("answers a move made after a reload that followed a read, under %s", async (_label, permissions) => {
		api = await load(config, permissions);
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "value" }, d: { value: "value" } });
		await reload();
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "value" }, d: { value: "value" } });
		await api.user.moveBoth("rl");
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: { value: "next" }, d: { value: "next" } });
	});

	it("runs no getter of the module it reloads, as a fresh import does not", async () => {
		api = await load(config);
		await api.user.callCounts();
		const shared = state();
		shared.calls = 0;
		await api.slothlet.api.reload("ns");
		expect(shared.calls).toBe(0);
		expect(await api.user.readBroken()).toEqual({ same: true, name: "RangeError", message: "the getter failed" });
	});

	it("holds a deny on both twins' members after a reload", async () => {
		api = await load(config, deny("rl.swing.**", "rl.dswing.**"));
		await api.user.readFreshBoth("rl");
		await api.user.moveBoth("rl");
		await reload();
		expect(await api.user.readFreshBoth("rl")).toEqual({ n: DENIED, d: DENIED });
	});
});

describe.each(getMatrixConfigs({}))("getter answer kept: reads earlier rounds fixed > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	for (const [context, within] of CONTEXTS) {
		it.each(PERMISSIONS.slice(0, 2))(
			`${context}, reads through getter answers answer as plain JS does, under %s`,
			async (_label, permissions) => {
				api = await load(config, permissions);
				await api.user.readStable();
				await api.user.keepBoth();
				expect(await within(api, () => api.user.readStable())).toEqual({
					member: { value: "value" },
					deep: { value: "deep" },
					counted: { value: "value" }
				});
				expect(await within(api, () => api.user.readKeptBoth())).toEqual({ n: { value: "value" }, d: { value: "value" } });
			}
		);

		it.each(
			PERMISSIONS.slice(0, 2).flatMap(([label, permissions]) => [
				["a member of an object it holds", "deep", label, permissions],
				["a member of an element of an array it holds", "element", label, permissions]
			])
		)(
			`${context}, a write to %s through a getter of an object assigned through the api lands as through the data member, under %s`,
			async (_what, shape, _label, permissions) => {
				const answers = {};
				for (const key of ["d", "n"]) {
					api = await load(config, permissions);
					answers[key] = await within(api, () => api.user.writeThroughAssigned(key, shape));
					await api.shutdown();
					api = null;
				}
				// Plain JS: the write lands on the object the member holds, read back the same way. A run with a tree of its own
				// keeps its writes to itself, through either twin.
				if (context === "outside a run" || context === "inside a snapshot run") expect(answers.d).toEqual({ through: 5, target: 5 });
				expect(answers.n).toEqual(answers.d);
			}
		);
	}

	it.each(PERMISSIONS.slice(0, 2))(
		"reading an element of a module's Proxy array runs its traps as plain JS does, under %s",
		async (_label, permissions) => {
			api = await load(config, permissions);
			const one = { traps: { get: 1 } };
			expect(await api.user.proxyElementTraps()).toEqual({
				"first element": { ...one, value: { value: "object" } },
				"repeated element": { ...one, value: { value: "object" } },
				"first member": { ...one, value: { value: 2 } },
				"repeated member": { ...one, value: { value: 2 } },
				"member of a read element": { ...one, value: { value: 1 } }
			});
		}
	);

	it.each([
		["permissions off", null],
		["permissions on", () => null],
		["a deny on everything below the array", (key) => `ns.${key}.**`],
		["a deny on an element", (key) => `ns.${key}.2`],
		["a deny on an element's member", (key) => `ns.${key}.2.a`]
	])("reads an element of a module's Proxy array as the array itself, under %s", async (_label, forKey) => {
		const answers = {};
		for (const key of ["darr", "parr"]) {
			const target = forKey === null ? null : forKey(key);
			api = await load(config, forKey === null ? {} : target === null ? ON : deny(target));
			answers[key] = await api.user.readElements(key);
			await api.shutdown();
			api = null;
		}
		expect(answers.parr).toEqual(answers.darr);
	});

	it.each(PERMISSIONS.slice(0, 2))("reads an object the module pushed onto its array as it is, under %s", async (_label, permissions) => {
		api = await load(config, permissions);
		expect(await api.user.readPushed()).toEqual({ element: { value: "object" }, member: { value: 9 }, same: { value: true } });
	});
});
