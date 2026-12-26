/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-option-off.test.vitest.mjs
 *	@Date: 2026-12-13T13:52:46-08:00 (1797198766)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T22:48:54-08:00 (1797835734)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview With the option off (the default), the behavior the option-on files only reach through an allowed
 * close: a callable value the module exports is api structure, and the behaviors re-homed here hold on the default path.
 * @description
 * Closing api structure is refused by default; data stays closable. A function or class a module exports is api
 * structure (#1464), so the host's close of it — and a definition that fixes a member of it — is refused with the
 * option off, whichever closings the module made to its own value; the leaf's reads and state still answer as the
 * value's own. The other sections re-home, with the option off, the close-independent behaviors of the files that
 * close api structure and therefore run with the option on: a closed data node listed, inspected and stripped of
 * nothing; a data node's accessors kept through a close; definitions queued through an unloaded folder's stand-in;
 * fixed definitions judged by the permission rules; and the members the host added carried into a run's tree. The
 * closed-listing section boots with the freeze option: the host's close of a function leaf is refused with the
 * option off (#1464), so the closed node it lists is only reachable with the option on.
 * @module tests/vitests/suites/proxies/api-structure-close-option-off
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import util from "node:util";
import slothlet from "@cldmv/slothlet";

const CLOSED_VALUES = resolve("tests/vitests/fixtures/frozen-callable-values/api");
const NAMES = ["frozenFn", "sealedFn", "closedFn", "FrozenClass", "SealedClass", "ClosedClass"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const SHAPE_FIXTURE = resolve("api_tests/api_test_node_shape_plain_js");
const NODE_LIST_FIXTURE = resolve("api_tests/api_test_node_set_prototype/host");
const LISTER = resolve("api_tests/api_test_closed_listing/lister");
const LAZY_KEYS_FIXTURE = resolve("api_tests/api_test_lazy_folder_keys");
const LAZY_ORDER_FIXTURE = resolve("api_tests/api_test_lazy_folder_order");

let twins = 0;

/**
 * A fresh copy of the fixture's module, imported as plain JavaScript.
 * @returns {Promise<object>} Its namespace.
 */
const twin = () => import(`${pathToFileURL(join(CLOSED_VALUES, "closed.mjs")).href}?off-twin-${++twins}`);

/**
 * Run one attempt and record how it ended.
 * @param {Function} attempt - The attempt.
 * @returns {string} The error's kind, or "ok".
 */
function tried(attempt) {
	try {
		attempt();
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What a value reports and how it takes writes, as a record two values can be compared by.
 * @param {Function} value - The function or class.
 * @returns {object} The record.
 */
function observe(value) {
	const before = Object.getOwnPropertyDescriptor(value, "tag");
	const record = {
		frozen: Object.isFrozen(value),
		sealed: Object.isSealed(value),
		extensible: Object.isExtensible(value),
		configurable: before?.configurable,
		writable: before?.writable,
		setNew: tried(() => {
			value.added = 1;
		}),
		defineNew: tried(() => Object.defineProperty(value, "defined", { value: 2 })),
		setOwn: tried(() => {
			value.tag = "z";
		}),
		defineOwn: tried(() => Object.defineProperty(value, "tag", { value: "y" })),
		deleteOwn: tried(() => {
			delete value.tag;
		})
	};
	const after = Object.getOwnPropertyDescriptor(value, "tag");
	record.added = value.added;
	record.defined = value.defined;
	record.tagAfter = after?.value;
	record.keys = Reflect.ownKeys(value).filter((key) => typeof key === "string" && ["tag", "added", "defined"].includes(key));
	return record;
}

/**
 * A record without `defineNew`, the one attempt the api leaf answers with the refusal where the plain value answers
 * the engine's error (#1464): every other field answers as the value's own.
 * @param {object} record - The record.
 * @returns {object} The record without `defineNew`.
 */
function withoutDefineNew(record) {
	const { defineNew: ___defineNew, ...rest } = record;
	return rest;
}

const matrix = ["eager/async", "lazy/live"].map((label) => {
	const [mode, runtime] = label.split("/");
	return { mode, runtime };
});

const apis = [];
const roots = [];

afterEach(async () => {
	while (apis.length) await apis.pop().slothlet.shutdown();
	while (roots.length) await rm(roots.pop(), { recursive: true, force: true });
});

/**
 * Build an instance over a temporary fixture whose module exports a named function and a named class, each holding
 * one static member; `closed` says whether the module freezes the function itself.
 * @param {object} options - The instance options.
 * @param {boolean} closed - Whether the module freezes its own function.
 * @returns {Promise<object>} The api.
 */
async function buildNamed({ mode, runtime }, closed) {
	const root = resolve("tmp", `slothlet-off-named-${Date.now()}-${Math.random().toString(36).slice(2)}`);
	roots.push(root);
	await mkdir(root, { recursive: true });
	const fn = `export const fn = () => 1;\nfn.tag = "a";${closed ? "\nObject.freeze(fn);" : ""}\n`;
	const klass = `export const klass = class { static tag = "d"; };\n`;
	await writeFile(join(root, "values.mjs"), `${fn}\n${klass}`);
	const api = await slothlet({ base: root, silent: true, mode, runtime });
	apis.push(api);
	return api;
}

describe.each(matrix)("a callable value the module exports is api structure with the option off ($mode/$runtime)", ({ mode, runtime }) => {
	it("a named export's own static member is the function's own: a fixed definition through the api is refused (#1464)", async () => {
		const api = await buildNamed({ mode, runtime }, false);
		const twinFn = (await import(`${pathToFileURL(join(roots.at(-1), "values.mjs")).href}?named-${++twins}`)).fn;
		expect(Object.defineProperty(twinFn, "fixed", { value: 2, writable: true, enumerable: true })).toBe(twinFn);
		// The function a module exports is api structure, so the definition that fixes a member of it is refused,
		// where the plain value takes it (#1464).
		expect(() => Reflect.defineProperty(api.values.fn, "fixed", { value: 2, writable: true, enumerable: true })).toThrow(REFUSED);
		expect(api.values.fn.fixed).toBeUndefined();
		expect(Object.getOwnPropertyDescriptor(api.values.fn, "fixed")).toBeUndefined();
	});

	it("a host close of the named function node is refused (#1464)", async () => {
		const api = await buildNamed({ mode, runtime }, false);
		expect(() => Object.preventExtensions(api.values.fn)).toThrow(REFUSED);
		expect(Object.isExtensible(api.values.fn)).toBe(true);
	});

	it("a fixed definition on the function the module froze itself answers the refusal where the twin's answers the engine's error (#1464)", async () => {
		const api = await buildNamed({ mode, runtime }, true);
		const plain = observe((await twin()).frozenFn);
		const leaf = observe(api.values.fn);
		// The state and every other attempt answer as the value's own; the define that fixes a new member is refused
		// through the api, where the plain frozen value answers the engine's TypeError (#1464).
		expect(withoutDefineNew(leaf)).toEqual(withoutDefineNew(plain));
		expect(leaf.defineNew).toBe("SlothletError");
		expect(plain.defineNew).toBe("TypeError");
	});

	it("a class named export with a static member: a fixed definition through the api is refused too (#1464)", async () => {
		const api = await buildNamed({ mode, runtime }, false);
		expect(() => Reflect.defineProperty(api.values.klass, "fixed", { value: 2, writable: true, enumerable: true })).toThrow(REFUSED);
		expect(api.values.klass.fixed).toBeUndefined();
		expect(Object.getOwnPropertyDescriptor(api.values.klass, "fixed")).toBeUndefined();
	});
});

describe.each(matrix)(
	"the fixture's module-closed values answer as their plain twins but for the refused define, with the option off ($mode/$runtime)",
	({ mode, runtime }) => {
		it("answers as the plain value's but for the refused define, at top level, for every name (#1464)", async () => {
			const module = await twin();
			const api = await slothlet({ base: CLOSED_VALUES, silent: true, mode, runtime });
			apis.push(api);
			for (const name of NAMES) {
				const plain = observe(module[name]);
				const leaf = observe(api.closed[name]);
				expect(withoutDefineNew(leaf)).toEqual(withoutDefineNew(plain));
				expect(leaf.defineNew).toBe("SlothletError");
				expect(plain.defineNew).toBe("TypeError");
			}
		});

		it("answers as the plain value's but for the refused define, inside a run, for every name (#1464)", async () => {
			const module = await twin();
			const api = await slothlet({ base: CLOSED_VALUES, silent: true, mode, runtime });
			apis.push(api);
			const inRun = await api.slothlet.context.run({}, () => NAMES.map((name) => observe(api.closed[name])));
			expect(inRun.map(withoutDefineNew)).toEqual(NAMES.map((name) => withoutDefineNew(observe(module[name]))));
			for (const leaf of inRun) expect(leaf.defineNew).toBe("SlothletError");
		});

		it("answers as the plain value's but for the refused define, once a lazy node has loaded, for every name (#1464)", async () => {
			const module = await twin();
			const api = await slothlet({ base: CLOSED_VALUES, silent: true, mode, runtime });
			apis.push(api);
			await api.closed;
			for (const name of NAMES) typeof api.closed[name];
			for (const name of NAMES) {
				const plain = observe(module[name]);
				const leaf = observe(api.closed[name]);
				expect(withoutDefineNew(leaf)).toEqual(withoutDefineNew(plain));
				expect(leaf.defineNew).toBe("SlothletError");
				expect(plain.defineNew).toBe("TypeError");
			}
		});
	}
);

/**
 * The names a function node's listing is kept to.
 * @type {string[]}
 */
const NODE_NAMES = ["length", "name", "prototype", "inherited", "unruled"];

/**
 * What a listing gives, as the lister reports it.
 * @param {object|Function} value - The value listed.
 * @param {string[]} names - The names to keep.
 * @param {string[]} [refused] - Names the reader is refused, left out of what may leave them out.
 * @returns {object} The listing.
 */
function plainListing(value, names, refused = []) {
	const pick = (keys) => keys.filter((key) => names.includes(key));
	const forIn = [];
	for (const name in value) forIn.push(name);
	return {
		keys: pick(Object.keys(value)),
		forIn: pick(forIn).filter((name) => !refused.includes(name)),
		ownKeys: pick(Reflect.ownKeys(value)),
		// Asked through a Proxy, so the language's own steps answer: V8 answers `Object.isFrozen` of a sealed plain
		// function `true` though its `prototype` is still writable, where the steps, and a Proxy of it, answer `false`.
		closed: [Object.isExtensible(new Proxy(value, {})), Object.isSealed(new Proxy(value, {})), Object.isFrozen(new Proxy(value, {}))]
	};
}

describe("a closed data function node is listed to a reader refused its values, with the freeze option on (eager/async)", () => {
	const rules = [{ caller: "lister.**", target: "leaf.only.inherited", effect: "allow" }];
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Build the instance, give the node a prototype when asked, and close it.
	 *
	 * The instance boots with the freeze option: the function a module exports is api structure (#1464), so the
	 * host's close of `leaf.only` is refused with the option off, and the closed node this section lists is only
	 * reachable with the option on.
	 * @param {boolean} give - Whether the node is given a prototype first.
	 * @param {string} how - How it is closed.
	 * @returns {Promise<object>} The node.
	 */
	const closedNode = async (give, how) => {
		api = await slothlet({
			base: NODE_LIST_FIXTURE,
			silent: true,
			mode: "eager",
			runtime: "async",
			api: { mutations: { freeze: true } },
			permissions: { policy: "deny", rules }
		});
		await api.slothlet.api.add("lister", LISTER, { id: "lister" });
		await api.leaf.only;
		await api.lister;
		if (give) Object.setPrototypeOf(api.leaf.only, { inherited: 5, unruled: 6 });
		Object[how](api.leaf.only);
		return api.leaf.only;
	};

	for (const give of [false, true]) {
		it.each(["preventExtensions", "seal", "freeze"])(
			`%s, ${give ? "given a prototype" : "with its own prototype"}: lists as its plain twin does`,
			async (how) => {
				const node = await closedNode(give, how);
				const plain = function only() {};
				if (give) Object.setPrototypeOf(plain, { inherited: 5, unruled: 6 });
				Object[how](plain);
				expect(await api.lister.listing("leaf.only", NODE_NAMES)).toEqual(plainListing(plain, NODE_NAMES, ["unruled"]));
				// The host lists and reads it as before.
				expect(plainListing(node, NODE_NAMES)).toEqual(plainListing(plain, NODE_NAMES));
				expect([node(), typeof node.prototype]).toEqual(["only", "object"]);
			}
		);

		it.each(["preventExtensions", "seal", "freeze"])(
			`%s, ${give ? "given a prototype" : "with its own prototype"}: describes its prototype without handing it over`,
			async (how) => {
				await closedNode(give, how);
				const { described, read } = await api.lister.member("leaf.only", "prototype");
				expect(described).not.toHaveProperty("threw");
				expect(described.enumerable).toBe(false);
				expect(read).toEqual({ threw: "PERMISSION_DENIED" });
				// Nothing the prototype holds is reached through what is described.
				expect(await api.lister.describedPrototypeMember("leaf.only", "constructor")).toHaveProperty("threw");
			}
		);
	}
});

/** The data nodes the accessor checks cover: how to reach each on the api, and the same value in plain JavaScript. */
const ACCESSOR_NODES = {
	inst: { node: (api) => api.inst, plain: async () => (await twinOf(SHAPE_FIXTURE, "inst.mjs")).default },
	kept: { node: (api) => api.shapes.kept, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).kept },
	plain: { node: (api) => api.shapes.plain, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).plain },
	listed: { node: (api) => api.listed, plain: async () => (await twinOf(SHAPE_FIXTURE, "listed.mjs")).listed }
};

/** The data nodes the shape checks cover: how to reach each on the api, and the same value in plain JavaScript. */
const SHAPE_NODES = {
	// `mates.pair` is not among these: the function one of a file's exports holds among others is api structure
	// (#1464), so its closing — and the non-configurable definitions `closedShape` makes on it — are refused with
	// the option off, pinned by the row below. (`folder/alpha.mjs` and `folder/beta.mjs` are self-named files,
	// whose own function is api structure and is refused with the option off — as is `valued`, the sole
	// self-named file's default function the load flattens onto its folder, pinned by the row below too.)
	inst: { node: (api) => api.inst, plain: async () => (await twinOf(SHAPE_FIXTURE, "inst.mjs")).default },
	kept: { node: (api) => api.shapes.kept, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).kept },
	plain: { node: (api) => api.shapes.plain, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).plain }
};

/** The data nodes the key-listing checks cover: how to reach each on the api, and the same value in plain JavaScript. */
const LIST_NODES = {
	inst: { node: (api) => api.inst, plain: async () => (await twinOf(SHAPE_FIXTURE, "inst.mjs")).default },
	kept: { node: (api) => api.shapes.kept, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).kept },
	plain: { node: (api) => api.shapes.plain, plain: async () => (await twinOf(SHAPE_FIXTURE, "shapes.mjs")).plain },
	listed: { node: (api) => api.listed, plain: async () => (await twinOf(SHAPE_FIXTURE, "listed.mjs")).listed }
};

let shapeTwins = 0;

/**
 * A fresh copy of one of the shape fixture's modules, imported as plain JavaScript.
 * @param {string} base - The fixture root.
 * @param {string} file - The file under the fixture.
 * @returns {Promise<object>} Its namespace.
 */
const twinOf = (base, file) => import(`${pathToFileURL(join(base, file)).href}?off-shape-${++shapeTwins}`);

/**
 * Build an instance over the shape fixture with every node the checks touch loaded.
 * @returns {Promise<object>} The api.
 */
const buildShape = async () => {
	const api = await slothlet({ base: SHAPE_FIXTURE, silent: true, mode: "eager", runtime: "async" });
	apis.push(api);
	await api.folder;
	await api.mates.pair;
	await api.valued;
	await api.inst;
	await api.shapes;
	await api.listed;
	return api;
};

/**
 * A member's descriptor as plain attributes.
 * @param {object} value - The value.
 * @param {string} key - The member.
 * @returns {object|undefined} Its shape.
 */
function shape(value, key) {
	const descriptor = Object.getOwnPropertyDescriptor(value, key);
	if (!descriptor) return undefined;
	return {
		kind: "value" in descriptor ? "data" : "accessor",
		get: typeof descriptor.get,
		set: typeof descriptor.set,
		writable: descriptor.writable,
		enumerable: descriptor.enumerable,
		configurable: descriptor.configurable
	};
}

/**
 * Define accessors and write a member, close the value, then read, write and describe them.
 * @param {object} value - The value.
 * @param {string} close - The `Object` method that closes it.
 * @returns {object} What it answered.
 */
function closedAccessors(value, close) {
	let stored = 2;
	Object.defineProperty(value, "acc", {
		get: () => stored,
		set: (next) => {
			stored = next;
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(value, "getOnly", { get: () => "only", enumerable: true, configurable: true });
	Reflect.set(value, "written", 4);
	Object[close](value);
	const read = value.acc;
	const wrote = Reflect.set(value, "acc", 7);
	return {
		read,
		wrote,
		afterWrite: value.acc,
		getOnly: value.getOnly,
		written: value.written,
		acc: shape(value, "acc"),
		getOnlyShape: shape(value, "getOnly"),
		writtenShape: shape(value, "written"),
		extensible: Object.isExtensible(value),
		sealed: Object.isSealed(value),
		frozen: Object.isFrozen(value)
	};
}

describe("closing a data node keeps its accessors, with the option off (eager/async)", () => {
	it.each(["preventExtensions", "seal", "freeze"])("%s: every data node answers as its plain value", async (close) => {
		const api = await buildShape();
		for (const [name, { node, plain }] of Object.entries(ACCESSOR_NODES)) {
			const expected = closedAccessors(await plain(), close);
			expect({ name, ...closedAccessors(node(api), close) }).toEqual({ name, ...expected });
		}
	});
});

/**
 * Give a value members of every kind, one fixed before the value is closed, close it, and read its shape.
 * @param {object|Function} value - The value.
 * @param {Function} close - How it is closed.
 * @param {{pinned?: boolean}} [options] - `pinned: false` leaves the non-configurable members out, for the
 *   cases the engine keeps the plain value's order in.
 * @returns {object} What it answered.
 */
function closedShape(value, close, { pinned = true } = {}) {
	value.first = 1;
	value[2] = "two";
	value.second = 2;
	value[SYMBOL_MEMBER] = "sym";
	value[0] = "zero";
	// Fixed before the value is closed, made after `first`: plain JavaScript keeps it in the order it was made.
	if (pinned) {
		Object.defineProperty(value, "second", { configurable: false });
		Object.defineProperty(value, "fixed", { value: 7, writable: true, enumerable: true, configurable: false });
	}
	value.last = 3;
	close(value);
	return {
		own: withoutInspectHook(Reflect.ownKeys(value)),
		keys: Object.keys(value),
		json: JSON.stringify(value),
		inspect: util.inspect(value)
	};
}

/** The member the shape checks plant under a symbol key. */
const SYMBOL_MEMBER = Symbol.for("slothlet.test.off.971.member");

/**
 * A closed node still lists the `util.inspect` hook its shell holds; it is left out of the comparison.
 * @param {Array<string|symbol>} keys - Own keys.
 * @returns {Array<string>} The keys as text, without the hook.
 */
const withoutInspectHook = (keys) => keys.filter((key) => key !== util.inspect.custom).map(String);

/**
 * The members a shape's node defines non-configurably: the defineProperty invariant fixes them on the shell where
 * they were defined, so a closed node prints them ahead of the members the value created earlier.
 * @type {string[]}
 */
const PINNED_KEYS = ["second", "fixed"];

/**
 * The members of a closed node's rendering in the order it prints them: the plain value's, with the members the node
 * defined non-configurably moved up to follow the integer keys.
 * @param {string} inspect - The plain value's `util.inspect` text.
 * @returns {string} The text with the pinned members moved after the integer keys.
 */
function sealedInspect(inspect) {
	const start = inspect.indexOf("{");
	const tag = inspect.slice(0, start);
	const members = inspect
		.slice(start + 2, -2)
		.split(",\n")
		.map((line) => line.trimStart());
	const position = (line) => Number(line.slice(1, line.indexOf("'", 1)));
	const isPosition = (line) => /^'(?:0|[1-9]\d*)':/.test(line);
	const pinned = (line) => PINNED_KEYS.some((key) => line.startsWith(`${key}:`));
	const ordered = [
		...members.filter((line) => isPosition(line)).sort((a, b) => position(a) - position(b)),
		...members.filter((line) => !isPosition(line) && pinned(line)),
		...members.filter((line) => !isPosition(line) && !pinned(line))
	];
	return `${tag}{\n  ${ordered.join(",\n  ")}\n}`;
}

describe("a closed data node lists, serializes and inspects as plain JavaScript, with the option off (eager/async)", () => {
	it.each(["open", "preventExtensions", "seal", "freeze"])("%s: key order, keys, JSON and inspect match plain JS", async (how) => {
		const close = how === "open" ? () => {} : (value) => Object[how](value);
		const api = await buildShape();
		for (const [name, { node, plain }] of Object.entries(SHAPE_NODES)) {
			const expected = closedShape(await plain(), close);
			const { inspect: wantPlain, ...want } = expected;
			const { inspect, ...shapeRecord } = closedShape(node(api), close);
			// A closed node prints as Node shows a hook-less proxy: the shell, wrapped. Inside the prefix, the
			// members are the plain value's with the node-defined non-configurable ones where the invariant
			// fixes them; `own`, `keys` and `json` go through the traps and answer the plain value's.
			const inside = inspect.startsWith("Proxy(") && inspect.endsWith(")") ? inspect.slice("Proxy(".length, -1) : inspect;
			expect({ name, how, ...shapeRecord, inside }).toEqual({
				name,
				how,
				...want,
				inside: how === "open" ? wantPlain : sealedInspect(wantPlain)
			});
		}
	});

	it.each(["open", "preventExtensions", "seal", "freeze"])(
		"%s: the content a closed node prints keeps the plain value's order",
		async (how) => {
			const close = how === "open" ? () => {} : (value) => Object[how](value);
			const api = await buildShape();
			for (const [name, { node, plain }] of Object.entries(SHAPE_NODES)) {
				// Checked without the pinned members: every case but the one the engine pins out keeps the plain
				// value's order.
				const got = closedShape(node(api), close, { pinned: false }).inspect;
				const want = closedShape(await plain(), close, { pinned: false }).inspect;
				const inside = got.startsWith("Proxy(") && got.endsWith(")") ? got.slice("Proxy(".length, -1) : got;
				expect({ name, how, inside }).toEqual({ name, how, inside: want });
			}
		}
	);

	it("a folder holding only a function is api structure: closing it is refused with the option off", async () => {
		const api = await buildShape();
		// `valued` is the sole self-named file's default function the load flattens onto its folder: the function a
		// module exports is api structure, so every closing is refused and the node stays open.
		for (const how of ["preventExtensions", "seal", "freeze"]) {
			expect(() => Object[how](api.valued)).toThrow(REFUSED);
			expect(Object.isExtensible(api.valued)).toBe(true);
		}
		expect(await api.valued()).toBe("valued");
	});

	it("a named function export beside another is api structure: closing it is refused with the option off", async () => {
		const api = await buildShape();
		// `mates.pair` is the function one of a file's exports holds among others: the function a module exports is
		// api structure (#1464), so every closing is refused and the node stays open.
		for (const how of ["preventExtensions", "seal", "freeze"]) {
			expect(() => Object[how](api.mates.pair)).toThrow(REFUSED);
			expect(Object.isExtensible(api.mates.pair)).toBe(true);
		}
		expect(await api.mates.pair()).toBe("pair");
	});
});

describe("a closed data node's key listings answer as plain JavaScript, with the option off (eager/async)", () => {
	/**
	 * Every string key of a value, and its enumerable ones.
	 * @param {object} value - The value.
	 * @returns {object} The listings.
	 */
	const listings = (value) => ({ own: Object.getOwnPropertyNames(value), keys: Object.keys(value) });

	it("a member defined non-enumerable is listed, open and frozen", async () => {
		const api = await buildShape();
		for (const [name, { node, plain }] of Object.entries(LIST_NODES)) {
			const want = (value) => {
				Object.defineProperty(value, "hiddenAcc", { get: () => 1, enumerable: false, configurable: true });
				Object.defineProperty(value, "hiddenData", { value: 2, writable: true, enumerable: false, configurable: true });
				const open = { ...listings(value), symbols: Object.getOwnPropertySymbols(value).length };
				Object.freeze(value);
				const frozen = listings(value);
				const accessor = Object.getOwnPropertyDescriptor(value, "hiddenAcc");
				const data = Object.getOwnPropertyDescriptor(value, "hiddenData");
				return {
					open,
					frozen,
					reads: [value.hiddenAcc, value.hiddenData],
					accessor: accessor && { kind: "value" in accessor ? "data" : "accessor", enumerable: accessor.enumerable },
					data: data && { value: data.value, enumerable: data.enumerable, writable: data.writable }
				};
			};
			expect({ name, ...want(node(api)) }).toEqual({ name, ...want(await plain()) });
		}
	});

	it("a member made in order is listed and serialized in that order, open and frozen", async () => {
		const api = await buildShape();
		for (const [name, { node, plain }] of Object.entries(LIST_NODES)) {
			const want = (value) => {
				Object.defineProperty(value, "acc", { get: () => 3, enumerable: true, configurable: true });
				Reflect.set(value, "later", 5);
				const open = { ...listings(value), json: JSON.stringify(value) };
				Object.freeze(value);
				return { open, frozen: { ...listings(value), json: JSON.stringify(value) } };
			};
			expect({ name, ...want(node(api)) }).toEqual({ name, ...want(await plain()) });
		}
	});

	it("a non-enumerable member written under a string and a symbol key reads and lists as the plain value's (#1287)", async () => {
		const api = await buildShape();
		for (const [name, { node, plain }] of Object.entries(LIST_NODES)) {
			const want = (value) => {
				const key = Symbol.for("slothlet.test.off.written-hidden");
				Object.defineProperty(value, "writtenHidden", { value: 1, writable: true, enumerable: false, configurable: true });
				Object.defineProperty(value, key, { value: 1, writable: true, enumerable: false, configurable: true });
				value.writtenHidden = 2;
				value[key] = { z: 1 };
				value.writtenHidden = 3;
				const data = Object.getOwnPropertyDescriptor(value, "writtenHidden");
				const symbol = Object.getOwnPropertyDescriptor(value, key);
				return {
					data: data && { value: data.value, writable: data.writable, enumerable: data.enumerable, configurable: data.configurable },
					symbol: symbol && {
						z: symbol.value?.z,
						writable: symbol.writable,
						enumerable: symbol.enumerable,
						configurable: symbol.configurable
					},
					keys: Object.keys(value),
					symbols: Object.getOwnPropertySymbols(value).length,
					spread: Object.keys({ ...value }),
					json: JSON.stringify(value)
				};
			};
			expect({ name, ...want(node(api)) }).toEqual({ name, ...want(await plain()) });
		}
	});
});

/** The names the order fixture's namespace holds. */
const ORDER_NAMES = ["ad", "alpha", "length", "name", "zeta", "e", "sub", "inner", "nope"];

/**
 * The host's listing of a path: every operation the language lists keys by.
 * @param {object} api - The instance.
 * @param {string} path - The node's dotted path.
 * @param {string[]} names - The names `in` asks about.
 * @param {boolean} [sort=true] - Whether the key lists are sorted.
 * @returns {object} The listing.
 */
function hostListing(api, path, names = ORDER_NAMES, sort = true) {
	let node = api;
	for (const key of path ? path.split(".") : []) node = node[key];
	const spread = { ...node };
	const forIn = [];
	for (const key in node) forIn.push(key);
	const sortedKeys = (list) => (sort ? [...list].sort() : list);
	return {
		keys: sortedKeys(Object.keys(node)),
		spreadKeys: sortedKeys(Object.keys(spread)),
		forIn: sortedKeys(forIn),
		ownKeys: sortedKeys(Reflect.ownKeys(node).map(String)),
		has: names.map((name) => name in node)
	};
}

/** The listing's member keys, whatever the operation gathered them by. */
const memberKeys = (listing) => ({ keys: listing.keys, spreadKeys: listing.spreadKeys, forIn: listing.forIn });

/**
 * The eager listing of a path after `act` has run on the eager instance.
 * @param {object} options - The instance options.
 * @param {string} path - The node's dotted path.
 * @param {string[]} names - The names `in` asks about.
 * @param {(eagerApi: object) => void|Promise<void>} act - What to do before listing.
 * @param {boolean} [sort=true] - Whether the key lists are sorted.
 * @returns {Promise<object>} The listing.
 */
async function eagerAfter(options, path, names, act, sort = true) {
	const eagerApi = await slothlet({ ...options, mode: "eager" });
	apis.push(eagerApi);
	try {
		await act(eagerApi);
		return hostListing(eagerApi, path, names, sort);
	} finally {
		await eagerApi.shutdown();
	}
}

describe("definitions queued through an unloaded folder's stand-in land and are listed straight after, with the option off", () => {
	for (const mode of ["eager", "lazy"]) {
		it(`${mode}/async: a member deleted and defined again is there, listed straight after the changes`, async () => {
			const options = { base: LAZY_ORDER_FIXTURE, runtime: "async", silent: true };
			const api = await slothlet({ ...options, mode });
			apis.push(api);
			// The definition is behind the queued removal as it is behind one made through a stand-in: the
			// member ends as the defined one, and the load does not replay the removal over it.
			delete api.ns.alpha;
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") expect(api.slothlet.node(api.ns).materialized).toBe(false);
			const ns = hostListing(api, "ns", ["alpha", "nope"], false);
			expect(ns.has).toEqual([true, false]);
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual({
				value: 5,
				writable: true,
				enumerable: true,
				configurable: true
			});
			expect(memberKeys(ns)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns",
						["alpha", "nope"],
						(eagerApi) => {
							delete eagerApi.ns.alpha;
							Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			await api.ns;
			expect(api.ns.alpha).not.toBeUndefined();
			expect("alpha" in api.ns).toBe(true);
		});

		it(`${mode}/async: a definition to a member the folder already has keeps the scan's place`, async () => {
			const options = { base: LAZY_ORDER_FIXTURE, runtime: "async", silent: true };
			const api = await slothlet({ ...options, mode });
			apis.push(api);
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") expect(api.slothlet.node(api.ns).materialized).toBe(false);
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			expect(memberKeys(ns)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns",
						ORDER_NAMES,
						(eagerApi) => {
							Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			expect(ns.has).toEqual([true, true, true, true, true, true, true, true, false]);
		});

		it(`${mode}/async: a definition to a member a stand-in's folder already has keeps the scan's place`, async () => {
			const options = { base: LAZY_ORDER_FIXTURE, runtime: "async", silent: true };
			const api = await slothlet({ ...options, mode });
			apis.push(api);
			const standIn = api.ns.sub;
			Object.defineProperty(standIn, "a", { value: 1, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							Object.defineProperty(eagerApi.ns.sub, "a", { value: 1, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true]);
		});

		it(`${mode}/async: a definition with enumerable false is described and listed as the loaded folder's is`, async () => {
			const options = { base: LAZY_ORDER_FIXTURE, runtime: "async", silent: true };
			const api = await slothlet({ ...options, mode });
			apis.push(api);
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
			if (mode === "lazy") expect(api.slothlet.node(api.ns).materialized).toBe(false);
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual({
				value: 5,
				writable: true,
				enumerable: false,
				configurable: true
			});
			const eager = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
				},
				false
			);
			// Object.keys, a spread and for…in leave a non-enumerable member out; Reflect.ownKeys still names it.
			expect(ns.keys).toEqual(eager.keys);
			expect(ns.spreadKeys).toEqual(eager.spreadKeys);
			expect(ns.forIn).toEqual(eager.forIn);
			expect(ns.ownKeys).toEqual(eager.ownKeys);
		});
	}

	it("lazy/async: the host lists a lazy folder and its nested folder before either loads, from the scan alone", async () => {
		const options = { base: LAZY_KEYS_FIXTURE, runtime: "async", silent: true };
		const api = await slothlet({ ...options, mode: "lazy" });
		apis.push(api);
		const ns = hostListing(api, "ns", ["free", "vault", "prim", "deep", "nope"]);
		// The listing answered from the scan alone: right after it, before anything could finish a load,
		// the folder has not loaded.
		expect(api.slothlet.node(api.ns).materialized).toBe(false);
		expect(ns.has).toEqual([true, true, true, true, false]);
		const eager = await eagerAfter(options, "ns", ["free", "vault", "prim", "deep", "nope"], () => {});
		expect(memberKeys(ns)).toEqual(memberKeys(eager));
	});
});
