/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/assigned-then-fixed-write.test.vitest.mjs
 *	@Date: 2026-12-22T11:48:23-08:00 (1797968903)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:28:18-08:00 (1797974898)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member assigned on a node takes a write after a definition fixes it non-configurable (#2148).
 *
 * The node's own store holds an assigned member read-only — the traps arbitrate writability — so a partial
 * definition of it (`{ configurable: false }`) must keep the member's logical writability when it lands on the
 * store: plain JS keeps `writable` where a definition leaves it out, and the write after the fix lands, as the
 * descriptor says it can. The plain twin of the fixture's object, held directly, is the oracle for every answer.
 * Rows run in eager/lazy × async/live × precise/fast, with permissions off and disabled, and with no permissions
 * configured; a rule denying the writer a member or its folder still refuses the write and the definition.
 * @module tests/vitests/suites/unified-wrapper/assigned-then-fixed-write
 */

import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_2148_assigned_fixed");
const DENIED = "PERMISSION_DENIED";

const PERMISSIONS = [
	["precise", { policy: "allow", caller: { attribution: "precise" }, rules: [] }],
	["fast", { policy: "allow", caller: { attribution: "fast" }, rules: [] }],
	["none", undefined],
	["off", { mode: "off" }],
	["disabled", { mode: "disabled" }]
];

const RUNS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const CONFIGS = RUNS.flatMap((run) => PERMISSIONS.map(([attribution, permissions]) => ({ ...run, attribution, permissions })));

/** The plain twin of the fixture's export: the same shape, held directly, for the oracle answers. */
function makeTwin() {
	return { obj: {}, own: 1, nested: { own2: 2 } };
}

/**
 * Boot the fixture.
 * @param {object} config - The mode, the runtime and the permissions option.
 * @returns {Promise<object>} The api.
 */
function boot({ mode, runtime, permissions }) {
	return slothlet({ base: FIXTURE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
}

/**
 * Where a member is made and fixed: its container on the api and on the twin, and how it comes to be there.
 * `assigned` members are assigned on the node, `defined` ones defined first, `own` ones are the export's own.
 */
const TARGETS = [
	{ name: "a member assigned on a node", key: "k", setup: "assign", at: (root) => root.data.obj },
	{ name: "a member defined first", key: "j", setup: "define", at: (root) => root.data.obj },
	{ name: "a member assigned on a nested node", key: "k", setup: "assign", at: (root) => root.data.nested },
	{ name: "an own member of the export", key: "own", setup: "own", at: (root) => root.data },
	{ name: "an own member of a nested node of the export", key: "own2", setup: "own", at: (root) => root.data.nested }
];

/** The twin's root, shaped as the api's: the container is found under `data` there, and directly here. */
const twinRoot = (twin) => ({ data: twin });

/**
 * The definitions and closings a member is fixed by, each leaving `writable` out (or closing the container).
 * @type {Array<{name: string, fix: function(object, string): void}>}
 */
const SHAPES = [
	{ name: "{ configurable: false }", fix: (o, k) => Object.defineProperty(o, k, { configurable: false }) },
	{
		name: "{ enumerable: false, configurable: false }",
		fix: (o, k) => Object.defineProperty(o, k, { enumerable: false, configurable: false })
	},
	{ name: "{ value, configurable: false }", fix: (o, k) => Object.defineProperty(o, k, { value: 5, configurable: false }) },
	{
		name: "{ configurable: false } then { value }",
		fix: (o, k) => {
			Object.defineProperty(o, k, { configurable: false });
			Object.defineProperty(o, k, { value: 9 });
		}
	},
	{ name: "Object.seal", fix: (o) => Object.seal(o) }
];

/**
 * Make the member the way the target says.
 * @param {object} container - The object the member sits on.
 * @param {object} target - A TARGETS entry.
 */
function setup(container, target) {
	if (target.setup === "assign") container[target.key] = 1;
	if (target.setup === "define")
		Object.defineProperty(container, target.key, { value: 1, writable: true, configurable: true, enumerable: true });
}

/**
 * Fix the member, write it, and read back what the object says about it.
 * @param {object} container - The object the member sits on.
 * @param {object} target - A TARGETS entry.
 * @param {object} shape - A SHAPES entry.
 * @returns {object} The write's outcome, the member's value and descriptor, and the container's keys.
 */
function observe(container, target, shape) {
	setup(container, target);
	shape.fix(container, target.key);
	let write = "ok";
	try {
		container[target.key] = 42;
	} catch (error) {
		write = error.name;
	}
	return {
		write,
		value: container[target.key],
		descriptor: Object.getOwnPropertyDescriptor(container, target.key),
		keys: Object.keys(container)
	};
}

describe.each(CONFIGS)("a member assigned on a node and then fixed takes a write (#2148) — $mode/$runtime/$attribution", (config) => {
	const label = config.attribution;
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	it("the write after the fix lands, as the descriptor says it can", async () => {
		api = await boot(config);
		const twin = makeTwin();
		// The oracle's answers first: plain JS keeps the member writable where the definition leaves it out.
		twin.obj.k = 1;
		Object.defineProperty(twin.obj, "k", { configurable: false });
		twin.obj.k = 42;
		expect(twin.obj.k, `twin (${label})`).toBe(42);
		api.data.obj.k = 1;
		Object.defineProperty(api.data.obj, "k", { configurable: false });
		api.data.obj.k = 42;
		expect(api.data.obj.k, `write after the fix (${label})`).toBe(42);
	});

	it("the descriptor the fix leaves says writable, as plain JS's does", async () => {
		api = await boot(config);
		const twin = makeTwin();
		twin.obj.k = 1;
		Object.defineProperty(twin.obj, "k", { configurable: false });
		const twinDescriptor = Object.getOwnPropertyDescriptor(twin.obj, "k");
		api.data.obj.k = 1;
		Object.defineProperty(api.data.obj, "k", { configurable: false });
		const descriptor = Object.getOwnPropertyDescriptor(api.data.obj, "k");
		expect(descriptor, `descriptor (${label})`).toEqual(twinDescriptor);
		expect(descriptor.writable, `writable (${label})`).toBe(true);
		expect(descriptor.configurable, `configurable (${label})`).toBe(false);
	});

	it("a partial definition naming read-only fixes the member read-only, as plain JS does", async () => {
		api = await boot(config);
		const twin = makeTwin();
		twin.obj.k = 1;
		Object.defineProperty(twin.obj, "k", { writable: false });
		expect(() => (twin.obj.k = 42), `twin refuses (${label})`).toThrow(TypeError);
		expect(twin.obj.k, `twin keeps (${label})`).toBe(1);
		api.data.obj.k = 1;
		Object.defineProperty(api.data.obj, "k", { writable: false });
		expect(() => (api.data.obj.k = 42), `node refuses (${label})`).toThrow(TypeError);
		expect(api.data.obj.k, `node keeps (${label})`).toBe(1);
	});

	it("a member defined first takes the write, as plain JS does", async () => {
		api = await boot(config);
		const twin = makeTwin();
		Object.defineProperty(twin.obj, "j", { value: 1, writable: true });
		twin.obj.j = 2;
		expect(twin.obj.j, `twin (${label})`).toBe(2);
		Object.defineProperty(api.data.obj, "j", { value: 1, writable: true });
		api.data.obj.j = 2;
		expect(api.data.obj.j, `write after a first definition (${label})`).toBe(2);
	});

	it("a member defined first and then fixed non-configurable takes the write, as plain JS does", async () => {
		api = await boot(config);
		const twin = makeTwin();
		Object.defineProperty(twin.obj, "j", { value: 1, writable: true, configurable: true });
		Object.defineProperty(twin.obj, "j", { configurable: false });
		twin.obj.j = 2;
		expect(twin.obj.j, `twin (${label})`).toBe(2);
		Object.defineProperty(api.data.obj, "j", { value: 1, writable: true, configurable: true });
		Object.defineProperty(api.data.obj, "j", { configurable: false });
		api.data.obj.j = 2;
		expect(api.data.obj.j, `write after the fix (${label})`).toBe(2);
		expect(Object.getOwnPropertyDescriptor(api.data.obj, "j"), `descriptor (${label})`).toEqual(
			Object.getOwnPropertyDescriptor(twin.obj, "j")
		);
	});

	describe.each(TARGETS)("$name", (target) => {
		it.each(SHAPES)("fixed by $name: the write, the value, the descriptor and the keys are plain JS's", async (shape) => {
			api = await boot(config);
			const twin = twinRoot(makeTwin());
			const expected = observe(target.at(twin), target, shape);
			const got = observe(target.at(api), target, shape);
			expect(got, `${target.name} / ${shape.name} (${label})`).toEqual(expected);
		});
	});
});

const DENY_RULES = [
	["a member", { caller: "writer.**", target: "data.obj.k:write", effect: "deny" }],
	["its folder", { caller: "writer.**", target: "data.obj.**:write", effect: "deny" }]
];

describe.each(RUNS)("a rule denying the writer a member still refuses its write and its definition (#2148) — $mode/$runtime", (run) => {
	let api;

	afterEach(async () => {
		if (api) {
			await api.shutdown();
			api = null;
		}
	});

	describe.each(DENY_RULES)("a :write deny on %s", (_name, rule) => {
		const bootDenied = () => boot({ ...run, permissions: { mode: "on", policy: "allow", rules: [rule] } });

		it("a member assigned and then fixed by the host: the writer's write and definitions are refused, the value stays", async () => {
			api = await bootDenied();
			api.data.obj.k = 1;
			Object.defineProperty(api.data.obj, "k", { configurable: false });
			api.data.obj.k = 42;
			const before = Object.getOwnPropertyDescriptor(api.data.obj, "k");
			expect(before.value).toBe(42);
			expect(await api.writer.write(["obj"], "k", 7)).toBe(DENIED);
			expect(await api.writer.define(["obj"], "k", { configurable: false })).toBe(DENIED);
			expect(await api.writer.define(["obj"], "k", { value: 9 })).toBe(DENIED);
			expect(Object.getOwnPropertyDescriptor(api.data.obj, "k")).toEqual(before);
			expect(api.data.obj.k).toBe(42);
		});

		it("a member assigned by the host: the writer's fixing definition is refused, and its write", async () => {
			api = await bootDenied();
			api.data.obj.k = 1;
			expect(await api.writer.define(["obj"], "k", { configurable: false })).toBe(DENIED);
			expect(await api.writer.write(["obj"], "k", 7)).toBe(DENIED);
			expect(Object.getOwnPropertyDescriptor(api.data.obj, "k")).toEqual({
				value: 1,
				writable: true,
				enumerable: true,
				configurable: true
			});
		});
	});
});
