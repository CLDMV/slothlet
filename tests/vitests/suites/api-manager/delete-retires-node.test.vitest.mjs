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
			{ name: "permissions on", permissions: { policy: "allow" } }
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
 * @returns {Promise<object>} The api.
 */
async function make({ mode, runtime, permissions }, override) {
	const rules = override ?? permissions;
	const api = await slothlet({ base: resolve(ROOT, "base"), mode, runtime, silent: true, ...(rules ? { permissions: rules } : {}) });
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

	it("answers as after remove() for a node at the root", async () => {
		const where = { kind: KINDS.data, holder: (api) => api, key: "rdata" };
		const removed = await observe(await make(config), { ...where, off: (api) => api.slothlet.api.remove("rdata") });
		const deleted = await observe(await make(config), {
			...where,
			off: (api) => {
				delete api.rdata;
			}
		});
		expect(deleted).toEqual(removed);
		expect(deleted.putBack).toBe(`throws ${PUT_BACK}`);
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
		const api = await make(config);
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
		expect(await answer(() => ((api.m.other = node), "stored"))).toBe(`"stored"`);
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

	it("keeps a run's own delete in the run", async () => {
		const api = await make(config);
		const node = api.m.data;
		await node.f();
		await api.slothlet.context.run.self({}, (view) => {
			delete view.m.data;
			return true;
		});
		await api.slothlet.context.run({}, () => api.act.drop("data"));
		expect(await answer(() => node.n)).toBe("1");
		expect(await answer(() => api.m.data.n)).toBe("1");
	});
});

describe("a delete that a deny refuses", () => {
	it.each(["eager", "lazy"])("retires nothing > %s", async (mode) => {
		const permissions = { policy: "allow", rules: [{ caller: "act.**", target: "m.data", effect: "deny" }] };
		const api = await make({ mode, runtime: "async", permissions });
		const node = api.m.data;
		await node.f();
		expect(await answer(() => api.act.drop("data"))).toBe("throws PERMISSION_DENIED");
		expect(await answer(() => node.f())).toBe(`"f"`);
		expect(await answer(() => api.m.data.n)).toBe("1");
	});
});
