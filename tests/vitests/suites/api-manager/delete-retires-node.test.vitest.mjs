/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/delete-retires-node.test.vitest.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete of an api member retires the node as `api.slothlet.api.remove()` retires it: what a held
 * reference and a function taken earlier answer is compared with the answer after a remove on the same fixture, and the
 * node cannot be stored back.
 * @module tests/vitests/suites/api-manager/delete-retires-node
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const ROOT = resolve("api_tests/api_test_delete_retire");
const PUT_BACK = "RETIRED_NODE_PUT_BACK";

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "permissions on", permissions: { policy: "allow", rules: [{ caller: "act.**", target: "m.**:write", effect: "allow" }] } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

const open = [];
afterEach(async () => {
	while (open.length) await open.pop().slothlet.shutdown();
});

/**
 * Compose the fixture: the root's data module, a module mounted at `m` and one at `act` that writes into it.
 * @param {object} config - The config.
 * @param {object} [permissions] - Permissions that replace the config's.
 * @param {object} [apiOptions] - The `api` options, for a row that fixes or closes something as its setup.
 * @returns {Promise<object>} The api.
 */
async function make({ mode, runtime, permissions }, override, apiOptions) {
	const rules = override ?? permissions;
	const api = await slothlet({
		base: resolve(ROOT, "base"),
		mode,
		runtime,
		silent: true,
		...(rules ? { permissions: rules } : {}),
		...(apiOptions ? { api: apiOptions } : {})
	});
	open.push(api);
	await api.slothlet.api.add("m", resolve(ROOT, "m"), { id: "gone" });
	await api.slothlet.api.add("act", resolve(ROOT, "act"), { id: "act" });
	return api;
}

/**
 * What a read answers: its value, or the error it throws.
 * @param {function(): *} read - The read.
 * @returns {Promise<string>} The answer.
 */
async function answer(read) {
	try {
		const value = await read();
		if (value === undefined) return "undefined";
		if (typeof value === "function") return "function";
		return JSON.stringify(value) ?? String(typeof value);
	} catch (error) {
		return `throws ${error?.code ?? error?.name}`;
	}
}

/** The node kinds, with what is read off a held reference and what is taken off it first. */
const KINDS = {
	data: { key: "data", reads: [(h) => h.n, (h) => h.deep.m, (h) => typeof h.f, (h) => h.f()], take: (h) => h.f },
	fn: { key: "fn", reads: [(h) => typeof h, (h) => h()], take: (h) => h },
	folder: { key: "fold", reads: [(h) => h.g(), (h) => h.v], take: (h) => h.g },
	instance: { key: "inst", reads: [(h) => h.v, (h) => h.m()], take: (h) => h.m },
	array: { key: "arr", reads: [(h) => h.length, (h) => h[0].n], take: null }
};

/**
 * Hold a node, take it off the api one way, and report everything that answers for it afterwards.
 * @param {object} api - The api.
 * @param {object} spec - The kind, where the node is (`holder`, `key`), and how it is taken off.
 * @returns {Promise<object>} The answers.
 */
async function observe(api, { kind, holder, key, off }) {
	const held = holder(api)[key];
	for (const read of kind.reads) await answer(() => read(held));
	const taken = kind.take ? kind.take(held) : null;
	await off(api);
	const after = {};
	for (let i = 0; i < kind.reads.length; i++) after[`held ${i}`] = await answer(() => kind.reads[i](held));
	after.taken = taken ? await answer(() => taken()) : "none";
	after.path = await answer(() => holder(api)[key]);
	after.listed = await answer(() => Object.keys(holder(api)).includes(key));
	after.keys = await answer(() => Object.keys(held));
	after.putBack = await answer(() => {
		holder(api)[key] = held;
		return "stored";
	});
	after.pathAfterPutBack = await answer(() => holder(api)[key]);
	return after;
}

/** Where the original and the copy of it are, for a node at the root and for one below it. */
const PLACES = {
	"at the root": {
		key: (kind) => `r${kind.key}`,
		original: (api, kind) => api[`r${kind.key}`],
		copy: (api) => api.copied,
		store: (api, node) => {
			api.copied = node;
		},
		drop: {
			original: (api, kind) => delete api[`r${kind.key}`],
			copy: (api) => delete api.copied
		},
		path: { original: (kind) => `r${kind.key}`, copy: () => "copied" }
	},
	"below the root": {
		original: (api, kind) => api.m[kind.key],
		copy: (api) => api.box.x,
		store: (api, node) => {
			// A second member keeps the namespace standing: remove() takes an emptied one off too, which a delete does not.
			api.box = { keep: 1 };
			api.box.x = node;
		},
		drop: {
			original: (api, kind) => delete api.m[kind.key],
			copy: (api) => delete api.box.x
		},
		path: { original: (kind) => `m.${kind.key}`, copy: () => "box.x" }
	}
};

/**
 * Store a node at a second key, take one of the two off the api, and report what both answer afterwards.
 * @param {object} api - The api.
 * @param {object} spec - The kind, the place, which of the two is taken off, and how.
 * @returns {Promise<object>} The answers.
 */
async function observeCopy(api, { kind, place, which, how }) {
	const original = place.original(api, kind);
	for (const read of kind.reads) await answer(() => read(original));
	place.store(api, original);
	const copy = place.copy(api);
	for (const read of kind.reads) await answer(() => read(copy));
	const taken = kind.take ? kind.take(copy) : null;
	if (how === "remove") await api.slothlet.api.remove(place.path[which](kind));
	else place.drop[which](api, kind);
	const after = {};
	for (let i = 0; i < kind.reads.length; i++) {
		after[`original ${i}`] = await answer(() => kind.reads[i](original));
		after[`copy ${i}`] = await answer(() => kind.reads[i](copy));
		after[`original path ${i}`] = await answer(() => kind.reads[i](place.original(api, kind)));
		after[`copy path ${i}`] = await answer(() => kind.reads[i](place.copy(api)));
	}
	after.taken = taken ? await answer(() => taken()) : "none";
	return after;
}

/**
 * The answers that are about the original node.
 * @param {object} answers - What {@link observeCopy} reported.
 * @returns {object} Those of it.
 */
function originalsOf(answers) {
	return Object.fromEntries(Object.entries(answers).filter(([key]) => key.startsWith("original")));
}

describe.each(CONFIGS)("a delete retires the node as remove() does > $mode / $runtime / $name", (config) => {
	it.each(Object.keys(KINDS))("answers as after remove() for a nested %s", async (name) => {
		const kind = KINDS[name];
		const where = { kind, holder: (api) => api.m, key: kind.key };
		const removed = await observe(await make(config), { ...where, off: (api) => api.slothlet.api.remove(`m.${kind.key}`) });
		const deleted = await observe(await make(config), {
			...where,
			off: (api) => {
				delete api.m[kind.key];
			}
		});
		expect(deleted).toEqual(removed);
		expect(deleted.putBack).toBe(`throws ${PUT_BACK}`);
	});

	it.each(Object.keys(KINDS))("answers as after remove() for a nested %s module code deletes", async (name) => {
		const kind = KINDS[name];
		const where = { kind, holder: (api) => api.m, key: kind.key };
		const removed = await observe(await make(config), { ...where, off: (api) => api.slothlet.api.remove(`m.${kind.key}`) });
		const deleted = await observe(await make(config), { ...where, off: (api) => api.act.drop(kind.key) });
		expect(deleted).toEqual(removed);
	});

	it.each(Object.keys(KINDS))("answers as after remove() for a %s at the root", async (name) => {
		const kind = KINDS[name];
		const where = { kind, holder: (api) => api, key: `r${kind.key}` };
		const removed = await observe(await make(config), { ...where, off: (api) => api.slothlet.api.remove(`r${kind.key}`) });
		const deleted = await observe(await make(config), {
			...where,
			off: (api) => {
				delete api[`r${kind.key}`];
			}
		});
		expect(deleted).toEqual(removed);
		expect(deleted.putBack).toBe(`throws ${PUT_BACK}`);
	});

	it("leaves the routine of a deleted member out of shutdown, as after remove()", async () => {
		const gather = async (off) => {
			const api = await make(config);
			await off(api);
			open.splice(open.indexOf(api), 1);
			globalThis.__slothletDeleteRetireLog = [];
			await api.slothlet.shutdown();
			return globalThis.__slothletDeleteRetireLog;
		};
		const removed = await gather((api) => api.slothlet.api.remove("m.shutdown"));
		const deleted = await gather((api) => {
			delete api.m.shutdown;
		});
		expect(deleted).toEqual(removed);
	});

	it("answers as after remove() for a member below the node taken off", async () => {
		const gather = async (off) => {
			const api = await make(config);
			const fold = api.m.fold;
			await fold.g();
			const g = fold.g;
			await off(api);
			return { g: await answer(() => g()), putBack: await answer(() => ((api.m.other = g), "stored")) };
		};
		const removed = await gather((api) => api.slothlet.api.remove("m.fold"));
		const deleted = await gather((api) => {
			delete api.m.fold;
		});
		expect(deleted).toEqual(removed);
		expect(deleted.putBack).toBe(`throws ${PUT_BACK}`);
	});

	it("refuses a node held before it loaded, and lists its keys without overflowing", async () => {
		const api = await make(config);
		const held = api.m.data;
		expect(await held.f()).toBe("f");
		delete api.m.data;
		expect(await answer(() => ((api.m.data = held), "stored"))).toBe(`throws ${PUT_BACK}`);
		expect(api.m.data).toBeUndefined();
		expect(() => Object.keys(held)).not.toThrow();
	});

	const ROUTES = {
		assignment: (api, node) => {
			api.m.data = node;
		},
		"another key": (api, node) => {
			api.m.other = node;
		},
		"the root": (api, node) => {
			api.other = node;
		},
		"Object.defineProperty": (api, node) => Object.defineProperty(api.m, "other", { value: node, configurable: true }),
		"Object.defineProperty at the root": (api, node) => Object.defineProperty(api, "other", { value: node, configurable: true }),
		"Object.defineProperties": (api, node) => Object.defineProperties(api.m, { other: { value: node, configurable: true } }),
		"Reflect.defineProperty": (api, node) => Reflect.defineProperty(api.m, "other", { value: node, configurable: true }),
		"Reflect.set": (api, node) => Reflect.set(api.m, "other", node),
		"Object.assign": (api, node) => Object.assign(api.m, { other: node }),
		"an array position": (api, node) => {
			api.m.arr[0] = node;
		},
		push: (api, node) => api.m.arr.push(node),
		"module code": (api, node) => api.act.put("other", node),
		"a run": (api, node) => api.slothlet.context.run({}, () => ((api.m.other = node), true))
	};

	it.each(Object.keys(ROUTES))("refuses a put-back through %s", async (route) => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		delete api.m.data;
		expect(await answer(() => ROUTES[route](api, node))).toBe(`throws ${PUT_BACK}`);
	});

	it("refuses a put-back after remove() and after a reload", async () => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		await api.slothlet.api.remove("m.data");
		expect(await answer(() => ((api.m.other = node), "stored"))).toBe(`throws ${PUT_BACK}`);
		await api.slothlet.reload();
		expect(await answer(() => ((api.m.other = node), "stored"))).toBe(`throws ${PUT_BACK}`);
	});

	it("stores a removed node inside a new container, where it reads as removed", async () => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		delete api.m.data;
		api.box = { inner: node };
		api.list = [node];
		api.map = new Map([["k", node]]);
		expect(await answer(() => api.box.inner.n)).toBe(await answer(() => node.n));
		expect(await answer(() => api.list[0].n)).toBe(await answer(() => node.n));
		expect(await answer(() => api.map.get("k").n)).toBe(await answer(() => node.n));
	});

	it("takes a fresh value at the key", async () => {
		const api = await make(config);
		delete api.m.data;
		api.m.data = { n: 5 };
		expect(await answer(() => api.m.data.n)).toBe("5");
	});

	it("leaves the node a deleted member only held, whole", async () => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		api.m.alias = node;
		delete api.m.alias;
		expect(await answer(() => node.f())).toBe(`"f"`);
		expect(await answer(() => api.m.data.n)).toBe("1");
		api.m.again = node;
		expect(await answer(() => api.m.again.n)).toBe("1");
	});

	it("retires nothing when the delete is refused", async () => {
		const api = await make(config, undefined, { mutations: { freeze: true } });
		const node = api.m.data;
		await node.f();
		Object.defineProperty(api.m, "data", { configurable: false });
		expect(await answer(() => delete api.m.data)).toBe("throws TypeError");
		expect(await answer(() => node.f())).toBe(`"f"`);
		expect(await answer(() => node.n)).toBe("1");
	});

	it("retires nothing when the member is only overwritten", async () => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		api.m.data = { n: 9 };
		expect(await answer(() => node.n)).toBe("1");
		expect(await answer(() => ((api.m.other = node), "stored"))).toBe(`"stored"`);
	});

	it.each(["reload", "restart", "api.reload"])("takes back a node %s replaced", async (how) => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		if (how === "api.reload") await api.slothlet.api.reload("gone");
		else await api.slothlet[how]();
		// At the root: a restart starts over, so the mount added after boot is not there to store it on.
		expect(await answer(() => ((api.kept = node), "stored"))).toBe(`"stored"`);
	});

	it.each([
		["shift", (list) => list.shift()],
		["splice", (list) => list.splice(0, 1)],
		["length = 0", (list) => (list.length = 0)],
		["delete of a position", (list) => delete list[0]]
	])("retires no array element on %s", async (_, change) => {
		const api = await make(config);
		const first = api.m.arr[0];
		const second = api.m.arr[1];
		expect(await answer(() => first.n)).toBe("1");
		expect(await answer(() => second.n)).toBe("2");
		change(api.m.arr);
		expect(await answer(() => second.n)).toBe("2");
		expect(await answer(() => first.n)).toBe("1");
		expect(await answer(() => ((api.m.other = second), "stored"))).toBe(`"stored"`);
	});

	it("keeps a run's own delete in the run, as a run keeps its own remove()", async () => {
		const gather = async (change) => {
			const api = await make(config);
			const node = api.m.data;
			await node.f();
			await change(api);
			return {
				held: await answer(() => node.f()),
				path: await answer(() => api.m.data.n),
				putBack: await answer(() => ((api.m.other = node), "stored"))
			};
		};
		const removed = await gather((api) =>
			api.slothlet.context.run({}, async () => {
				await api.slothlet.api.remove("m.data");
				return true;
			})
		);
		const throughView = await gather((api) => api.slothlet.context.run.self({}, (view) => delete view.m.data));
		const throughModule = await gather((api) => api.slothlet.context.run({}, () => api.act.drop("data")));
		expect(throughView).toEqual(removed);
		expect(throughModule).toEqual(removed);
	});

	describe.each(Object.keys(PLACES))("with a copy %s", (where) => {
		const place = PLACES[where];
		it.each(Object.keys(KINDS).flatMap((name) => ["original", "copy"].map((which) => [name, which])))(
			"answers as after remove() for a %s whose %s is deleted",
			async (name, which) => {
				const spec = { kind: KINDS[name], place, which };
				const removed = await observeCopy(await make(config), { ...spec, how: "remove" });
				const deleted = await observeCopy(await make(config), { ...spec, how: "delete" });
				// remove() of a member at the root that holds another node answers false and takes nothing off, so for the
				// copy there the two agree only on what the original answers.
				const rootCopy = where === "at the root" && which === "copy";
				const compared = (answers) => (rootCopy ? originalsOf(answers) : answers);
				expect(compared(deleted)).toEqual(compared(removed));
			}
		);
	});
});

it.each(CONFIGS)("deletes a node that holds a non-configurable member ($mode, $runtime, $name)", async (config) => {
	const api = await make(config, undefined, { mutations: { freeze: true } });
	await api.m.data.f();
	Object.defineProperty(api.m.data, "fixed", { value: 1, enumerable: true, configurable: false });
	expect(await answer(() => delete api.m.data)).toBe("true");
	expect(api.m.data).toBeUndefined();
});

it.each(CONFIGS)("shifts an array that holds a node deleted since ($mode, $runtime, $name)", async (config) => {
	const api = await make(config);
	await api.m.data.f();
	await api.m.arr;
	const { length } = api.m.arr;
	const first = api.m.arr[0].n;
	api.m.arr.push(api.m.data);
	delete api.m.data;
	expect(await answer(() => api.m.arr.shift().n)).toBe(JSON.stringify(first));
	expect(api.m.arr.length).toBe(length);
});

it.each(CONFIGS)("a folder's delete leaves another path's node it holds following its module ($mode, $runtime, $name)", async (config) => {
	const api = await make(config);
	await api.slothlet.api.add("w", resolve("api_tests/api_test_api_node_module_object/host"), { id: "w" });
	await api.w.state;
	await api.w.state.config;
	await api.w.state.config.nested;
	await api.m.fold.g();
	const changed = api.w.state.config.nested.a + 1;
	api.m.fold.x = api.w.state.config.nested;
	delete api.m.fold;
	await api.w.state.setNested(changed);
	expect(api.w.state.config.nested.a).toBe(changed);
});

it.each(CONFIGS)("reverses an array built with a node deleted since ($mode, $runtime, $name)", async (config) => {
	const api = await make(config);
	await api.m.data.f();
	api.m.list = [api.m.data, { n: 9 }];
	delete api.m.data;
	expect(await answer(() => api.m.list.reverse().length)).toBe("2");
	expect(api.m.list[0].n).toBe(9);
	expect(api.m.list[1]?.n).toBeUndefined();
});

it.each(CONFIGS)("reverses an inline array holding a node deleted since ($mode, $runtime, $name)", async (config) => {
	const api = await make(config);
	await api.m.data.f();
	await api.slothlet.api.add("inline", { exports: { list: [api.m.data, { n: 9 }] } });
	delete api.m.data;
	expect(await answer(() => api.inline.list.reverse().length)).toBe("2");
	expect(api.inline.list[0].n).toBe(9);
	expect(api.inline.list[1]?.n).toBeUndefined();
});

it.each(CONFIGS)("refuses a put-back into an array that contains undefined ($mode, $runtime, $name)", async (config) => {
	const api = await make(config);
	await api.slothlet.api.add("synth", { exports: { v: () => "added" } });
	const node = api.synth;
	api.m.sparse = [undefined, { n: 2 }];
	delete api.synth;
	expect(await answer(() => (api.m.sparse[1] = node))).toBe(`throws ${PUT_BACK}`);
});

describe("a delete that a deny refuses", () => {
	it.each(["eager", "lazy"])("retires nothing > %s", async (mode) => {
		const permissions = {
			policy: "allow",
			rules: [
				{ caller: "act.**", target: "m.**:write", effect: "allow" },
				{ caller: "act.**", target: "m.data:write", effect: "deny" }
			]
		};
		const api = await make({ mode, runtime: "async", permissions });
		const node = api.m.data;
		await node.f();
		expect(await answer(() => api.act.drop("data"))).toBe("throws PERMISSION_DENIED");
		expect(await answer(() => node.f())).toBe(`"f"`);
		expect(await answer(() => api.m.data.n)).toBe("1");
	});
});
