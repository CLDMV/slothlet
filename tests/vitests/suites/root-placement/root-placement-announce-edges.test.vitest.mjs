/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-announce-edges.test.vitest.mjs
 *	@Date: 2026-12-19T12:50:11-08:00 (1797713411)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:05:55-08:00 (1797714355)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Edges of the runtime events for api root members, and of a function root's fixed members (#1717).
 * @description
 * A definition that creates a member without naming a value or an accessor announces it with `impl: undefined`; a
 * definition that names one half of an accessor reports what the member holds once it stands (the getter when it keeps
 * one); a symbol key announces nothing; deleting a member a still-added module built (an add at the root, a versioned
 * add under its version tag) announces no `impl:removed`. A function root's own fixed `toString` and `prototype` take
 * the same definition again and answer as a plain function does. Eager and lazy, async and live, permissions off and on.
 *
 * Fixtures: `api_tests/api_test_root_placement` (`base/act.mjs`, `other/`), and `tmp/root-placement-announce-edges/root`
 * (written at run time: a default function holding its own non-enumerable `toString`).
 *
 * @module tests/vitests/suites/root-placement/root-placement-announce-edges
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");
const FUNCTION_ROOT = path.join(process.cwd(), "tmp", "root-placement-announce-edges", "root");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

const OWN_TO_STRING = `Object.defineProperty(root, "toString", {
	value: function toString() {
		return "custom";
	},
	writable: true,
	enumerable: false,
	configurable: true
});`;

beforeAll(() => {
	mkdirSync(FUNCTION_ROOT, { recursive: true });
	writeFileSync(
		path.join(FUNCTION_ROOT, "root.mjs"),
		`export default function root() {\n\treturn "root";\n}\n${OWN_TO_STRING}\nexport function named() {\n\treturn "named";\n}\n`
	);
});

afterAll(() => {
	rmSync(path.dirname(FUNCTION_ROOT), { recursive: true, force: true });
});

/**
 * A plain function shaped as the function root's: its own non-enumerable `toString`.
 * @returns {Function} The twin.
 */
function functionTwin() {
	const twin = function root() {
		return "root";
	};
	Object.defineProperty(twin, "toString", {
		value: function toString() {
			return "custom";
		},
		writable: true,
		enumerable: false,
		configurable: true
	});
	return twin;
}

describe.each(MATRIX)("root member event edges — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load a base and record every `impl:*` event from then on, with its `impl`.
	 * @param {string} [base] - The base folder.
	 * @returns {Promise<Array<{event: string, path: Array<string>, source: string, impl: *}>>} The record.
	 */
	async function load(base = path.join(FIXTURE, "base")) {
		const config = { base, mode, runtime, silent: true };
		if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
		api = await slothlet(config);
		const events = [];
		for (const event of ["impl:created", "impl:changed", "impl:removed"])
			api.slothlet.lifecycle.on(event, (data) => events.push({ event, path: data.path, source: data.source, impl: data.impl }));
		return events;
	}

	it("a definition that creates a member with no value or accessor announces impl:created with impl undefined", async () => {
		const events = await load();
		const twin = {};
		const generic = { enumerable: true, configurable: true, writable: true };
		expect(Reflect.defineProperty(api, "gen", generic)).toBe(Reflect.defineProperty(twin, "gen", generic));
		expect("gen" in api).toBe(true);
		expect(api.gen).toBe(twin.gen);
		expect(events).toEqual([{ event: "impl:created", path: ["gen"], source: "runtime", impl: undefined }]);
	});

	it("Object.defineProperty with only a setter over a getter reports the getter the member keeps", async () => {
		const events = await load();
		const get = () => 1;
		const set = () => {};
		Object.defineProperty(api, "acc", { get, enumerable: true, configurable: true });
		Object.defineProperty(api, "acc", { set });
		expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(get);
		expect(events.map(({ event, impl }) => ({ event, impl }))).toEqual([
			{ event: "impl:created", impl: get },
			{ event: "impl:changed", impl: get }
		]);
	});

	it("__defineSetter__ over a getter reports the getter the member keeps", async () => {
		const events = await load();
		const get = () => 1;
		const set = () => {};
		Object.prototype.__defineGetter__.call(api, "acc", get);
		Object.prototype.__defineSetter__.call(api, "acc", set);
		expect(events.map(({ event, impl }) => ({ event, impl }))).toEqual([
			{ event: "impl:created", impl: get },
			{ event: "impl:changed", impl: get }
		]);
	});

	it("a symbol key announces nothing", async () => {
		const events = await load();
		const key = Symbol.for("root-placement-tag");
		api[key] = 1;
		Object.defineProperty(api, key, { value: 2, writable: true, enumerable: true, configurable: true });
		delete api[key];
		expect(key in api).toBe(false);
		expect(events).toEqual([]);
	});

	// Seam M: until the mount-delete refusal (#1719) lands, a delete of a member a still-added module built leaves the
	// module registered, so it is not announced.
	it("deleting a member an add at the root built fires no impl:removed", async () => {
		const events = await load();
		await api.slothlet.api.add("", { exports: { rootping: () => "rp" } });
		api.hostOwn = 1;
		events.length = 0;
		expect(delete api.rootping).toBe(true);
		expect("rootping" in api).toBe(false);
		expect(delete api.hostOwn).toBe(true);
		expect(events.map(({ event, path: at }) => ({ event, path: at }))).toEqual([{ event: "impl:removed", path: ["hostOwn"] }]);
	});

	it("deleting the version tag a versioned add landed under fires no impl:removed", async () => {
		const events = await load();
		await api.slothlet.api.add("authv", path.join(FIXTURE, "other"), { version: { tag: "v1" } });
		events.length = 0;
		expect(delete api.v1).toBe(true);
		expect("v1" in api).toBe(false);
		expect(events).toEqual([]);
	});

	it("the same fixed definition of a function root's own toString, made again, answers as on a plain function", async () => {
		await load(FUNCTION_ROOT);
		const twin = functionTwin();
		const fixed = { writable: false, enumerable: false, configurable: false };
		const answers = (target) => [
			Reflect.defineProperty(target, "toString", fixed),
			Reflect.defineProperty(target, "toString", fixed),
			Reflect.defineProperty(target, "toString", fixed),
			target.toString()
		];
		expect(answers(api)).toEqual(answers(twin));
		expect(answers(api)).toEqual([true, true, true, "custom"]);
	});

	it("a function root's read-only prototype takes its own value again, as on a plain function", async () => {
		await load(FUNCTION_ROOT);
		const twin = functionTwin();
		const answers = (target) => [
			Reflect.defineProperty(target, "prototype", { writable: false }),
			Reflect.defineProperty(target, "prototype", { value: target.prototype, writable: false }),
			Reflect.defineProperty(target, "prototype", { value: {}, writable: false })
		];
		expect(answers(api)).toEqual(answers(twin));
	});
});
