/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-function-leaf.test.vitest.mjs
 *	@Date: 2026-12-18T18:26:00-08:00 (1797647160)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:26:34-08:00 (1797816394)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function a module exports is an api leaf, not plain data: with the option off, closing it — a lone
 * default-exported function file node (a function, an arrow, an async function, a generator, a class), or a function or
 * class one of the file's named exports holds — throws `API_STRUCTURE_CLOSE_REFUSED`, as closing any other api node
 * does, and so does defining a non-configurable member on it. The plain data the api holds (an object, an array, a
 * `Map`, a class instance) still closes, as does a named export that holds data, a function inside a data value (an
 * exported object's method), and a function assigned to the api. The option on closes a function leaf as the option
 * always has.
 * @module tests/vitests/suites/proxies/api-structure-close-function-leaf
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_function_leaf");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const KINDS = ["freeze", "seal", "preventExtensions"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const FUNCTION_LEAVES = ["fn", "arrow", "asyncfn", "genfn", "cls"];
const CALLS = {
	fn: async (node) => await node(),
	arrow: async (node) => await node(),
	asyncfn: async (node) => await node(),
	genfn: async (node) => (await node().next()).value,
	cls: async (node) => new node().who()
};
const DATA = [
	["an object file", "obj", (node) => Object.isFrozen(node)],
	["an array file", "arr", (node) => Object.isFrozen(node)],
	["a Map file", "map", (node) => Object.isFrozen(node)],
	["a class-instance file", "inst", (node) => Object.isFrozen(node)]
];

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answer = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(CONFIGS)("a function a module exports is api structure with the option off ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/** Load the instance; in lazy mode the rows await their node before asking, the await-first rule the lazy answers follow. */
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
	};

	it.each(FUNCTION_LEAVES.flatMap((name) => KINDS.map((kind) => [name, kind])))(
		"%s: %s is refused, and the node stays extensible and callable",
		async (name, kind) => {
			await load();
			await api[name];
			expect(answer(() => Object[kind](api[name]))).toBe(REFUSED);
			expect(Object.isExtensible(api[name])).toBe(true);
			expect(await CALLS[name](api[name])).toBe(name);
		}
	);

	it.each(FUNCTION_LEAVES)("%s: a non-configurable definition is refused, and the member is not fixed", async (name) => {
		await load();
		await api[name];
		expect(answer(() => Object.defineProperty(api[name], "q", { value: 1, configurable: false }))).toBe(REFUSED);
		expect("q" in api[name]).toBe(false);
	});

	it.each(DATA)("%s still closes", async (_label, name, closed) => {
		await load();
		await api[name];
		expect(answer(() => Object.freeze(api[name]))).toBe("ok");
		expect(closed(api[name])).toBe(true);
	});

	it.each(KINDS)("%s of a named function export is refused, and the node stays extensible and callable", async (kind) => {
		await load();
		await api.multi;
		expect(answer(() => Object[kind](api.multi.helper))).toBe(REFUSED);
		expect(Object.isExtensible(api.multi.helper)).toBe(true);
		expect(await api.multi.helper()).toBe("helper");
	});

	it.each(KINDS)("%s of a named function export named like its file is refused", async (kind) => {
		await load();
		await api.multi;
		expect(answer(() => Object[kind](api.multi.multi))).toBe(REFUSED);
		expect(Object.isExtensible(api.multi.multi)).toBe(true);
		expect(await api.multi.multi()).toBe("multi");
	});

	it.each(KINDS)("%s of a named class export is refused, and the node stays extensible and callable", async (kind) => {
		await load();
		await api.multi;
		expect(answer(() => Object[kind](api.multi.Kind))).toBe(REFUSED);
		expect(Object.isExtensible(api.multi.Kind)).toBe(true);
		expect(await new api.multi.Kind().who()).toBe("kind");
	});

	it("a named export that holds data still closes, and so does a function inside a data value", async () => {
		await load();
		await api.multi;
		await api.data;
		expect(answer(() => Object.freeze(api.multi.config))).toBe("ok");
		expect(Object.isFrozen(api.multi.config)).toBe(true);
		expect(answer(() => Object.freeze(api.data.handler))).toBe("ok");
		expect(Object.isFrozen(api.data.handler)).toBe(true);
		expect(await api.data.handler()).toBe("handler");
	});

	it.each(KINDS)("%s of a self-named file's own function is refused, and the node stays extensible and callable", async (kind) => {
		await load();
		await api.lib.solo;
		expect(answer(() => Object[kind](api.lib.solo))).toBe(REFUSED);
		expect(Object.isExtensible(api.lib.solo)).toBe(true);
		expect(await api.lib.solo()).toBe("solo");
	});

	it.each(KINDS)("%s of a self-named file's own function below a nested folder is refused in lazy mode too", async (kind) => {
		await load();
		await api.lib.deep.thing;
		expect(answer(() => Object[kind](api.lib.deep.thing))).toBe(REFUSED);
		expect(Object.isExtensible(api.lib.deep.thing)).toBe(true);
		expect(await api.lib.deep.thing()).toBe("thing");
	});

	it.each(KINDS)(
		"%s of a self-named file's own function under a hyphenated folder is refused: the folder is named as the api names it",
		async (kind) => {
			await load();
			await api.userData.getUser;
			expect(answer(() => Object[kind](api.userData.getUser))).toBe(REFUSED);
			expect(Object.isExtensible(api.userData.getUser)).toBe(true);
			expect(await api.userData.getUser()).toBe("getUser");
		}
	);

	it.each(KINDS)("%s of a self-named file's own function mounted below a two-segment mount is refused", async (kind) => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true });
		await api.slothlet.api.add(["x", "lib"], FIXTURE);
		await api.x.lib.solo;
		expect(answer(() => Object[kind](api.x.lib.solo))).toBe(REFUSED);
		expect(Object.isExtensible(api.x.lib.solo)).toBe(true);
		expect(await api.x.lib.solo()).toBe("solo");
	});

	it("a function assigned to the api still closes", async () => {
		await load();
		api.f = function assigned() {
			return "assigned";
		};
		expect(answer(() => Object.freeze(api.f))).toBe("ok");
		expect(Object.isFrozen(api.f)).toBe(true);
		expect(await api.f()).toBe("assigned");
	});
});

describe("the option on closes a function leaf as it always has", () => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each(KINDS)("%s is taken", async (kind) => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true, api: { mutations: { freeze: true } } });
		expect(answer(() => Object[kind](api.fn))).toBe("ok");
		expect(Object.isExtensible(api.fn)).toBe(false);
		expect(await api.fn()).toBe("fn");
	});

	it.each(KINDS)("%s of a named function export is taken too", async (kind) => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true, api: { mutations: { freeze: true } } });
		expect(answer(() => Object[kind](api.multi.helper))).toBe("ok");
		expect(Object.isExtensible(api.multi.helper)).toBe(false);
		expect(await api.multi.helper()).toBe("helper");
	});
});
