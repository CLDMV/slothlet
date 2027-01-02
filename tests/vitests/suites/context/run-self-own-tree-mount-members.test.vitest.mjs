/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-own-tree-mount-members.test.vitest.mjs
 *	@Date: 2026-12-23T20:37:52-08:00 (1798087072)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T23:18:15-08:00 (1798096695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The members of a function added over an object the host wrote are api members in a run's own tree as they
 * are anywhere else: a deny rule below one holds for reads and writes, with and without a tree of the run's own and in a
 * run opened in the run; a change the host makes through `api` in the run reaches the instance and the run's copy; and a
 * change made through the run's view stays in the run.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`, `api/reader/go.mjs` is the module the
 * rules name, and `other/leaf.mjs` is the folder a run adds to get a tree of its own.
 */
import path from "node:path";
import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-self-mount-members");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");

/** Where each member the rules cover is read and written, below `self.tree.first.hns`. */
const MEMBERS = {
	export: ["secret"],
	object: ["cfg", "secret"],
	element: ["list", 0, "secret"],
	frozen: ["frozen", "secret"],
	instance: ["svc", "secret"]
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	mkdirSync(path.join(BASE, "reader"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	writeFileSync(path.join(BASE, "tree", "first", "a.mjs"), "export const a = 1;\n");
	writeFileSync(path.join(OTHER, "leaf.mjs"), "export const leaf = () => 1;\n");
	writeFileSync(
		path.join(BASE, "reader", "go.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
export const go = async (keys, value) => {
	await self.tree.first;
	try {
		let holder = self.tree.first.hns;
		for (const key of keys.slice(0, -1)) holder = holder[key];
		const last = keys[keys.length - 1];
		if (value !== undefined) holder[last] = value;
		return String(holder[last]);
	} catch (error) {
		return error.code === "PERMISSION_DENIED" ? "DENIED" : error.name;
	}
};
`
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** A class whose instances hold a member of their own, the way a module's service does. */
class Svc {
	constructor() {
		this.secret = "s";
	}
}

/**
 * What the add brings: a function with members of its own, and named exports beside it.
 * @returns {object} The exports.
 */
function brought() {
	const held = function incoming() {
		return "fn";
	};
	held.own = 1;
	held.deep = { a: 1 };
	const helper = function helper() {
		return held.deep;
	};
	helper.cfg = { a: 1 };
	held.helper = helper;
	Object.defineProperty(held, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
	return {
		default: held,
		secret: "s",
		cfg: { secret: "s", a: 1 },
		list: [{ secret: "s" }],
		frozen: Object.freeze({ secret: "s" }),
		svc: new Svc(),
		dup: 2
	};
}

let api;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

/**
 * Build an instance with the add mounted over an object the host wrote.
 * @param {object} cfg - The row's config.
 * @param {object} [permissions] - The permission settings.
 * @returns {Promise<object>} The exports the add brought.
 */
async function make(cfg, permissions) {
	api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(permissions ? { permissions } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1, dup: 1 };
	const exports = brought();
	await api.slothlet.api.add("tree.first.hns", exports, { id: "M" });
	return exports;
}

/** A class whose method and `toJSON` read a public field. */
class Counted {
	count = 1;
	get() {
		return this.count;
	}
	toJSON() {
		return { count: this.count };
	}
}

/** A class without a `toJSON`, holding an object a method changes. */
class Nested {
	o = { b: 1 };
	bump() {
		this.o.b = 7;
	}
}

/** The same with a `#private` field beside it. */
class Sealed {
	#p = 3;
	count = 1;
	get() {
		return `${this.#p}:${this.count}`;
	}
	toJSON() {
		return { p: this.#p, count: this.count };
	}
}

/**
 * Mount an instance, write its public field in a run, and hand what the run sees to `look`.
 * @param {object} cfg - The configuration, with `tree` and `site`.
 * @param {Function} Type - The instance's class.
 * @param {Function} look - Reads the instance in the run.
 * @returns {Promise<*>} What `look` answered.
 */
async function writtenInRun(cfg, Type, look) {
	await make(cfg);
	const place = cfg.site === "mount" ? "held" : "fresh";
	if (cfg.site === "mount") api.tree.first.held = { x: 1 };
	await api.slothlet.api.add(`tree.first.${place}`, { default: () => 1, s: new Type() }, { id: "N" });
	let out;
	await api.slothlet.context.run.self({}, async (view) => {
		if (cfg.tree === "ownTree") await view.slothlet.api.add("runOwn", OTHER);
		const instance = view.tree.first[place].s;
		instance.count = 5;
		out = look(instance);
	});
	return out;
}

/** Where a member can hold an instance: what it holds, and how the instance is reached from the member. */
const HOLDERS = [
	{ holder: "a plain object", hold: (s) => ({ s }), reach: (held) => held.s },
	{ holder: "an array", hold: (s) => [s], reach: (held) => held[0] },
	{ holder: "two plain objects", hold: (s) => ({ d: { s } }), reach: (held) => held.d.s }
];

const HELD_CONFIGS = [];
const RECEIVER_CONFIGS = [];
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, isolation });

for (const cfg of CONFIGS)
	for (const tree of ["noTree", "ownTree"]) for (const site of ["mount", "fresh"]) RECEIVER_CONFIGS.push({ ...cfg, tree, site });
// Without a tree of its own, a run under full isolation serializes from the instance itself.
for (const cfg of RECEIVER_CONFIGS)
	if (cfg.tree === "ownTree" || cfg.isolation === "partial") for (const held of HOLDERS) HELD_CONFIGS.push({ ...cfg, ...held });

const RULE_CONFIGS = [];
for (const cfg of CONFIGS)
	for (const attribution of ["precise", "fast"])
		for (const tree of ["noTree", "ownTree", "nested", "nestedOwn"])
			for (const effect of ["allow", "deny"]) RULE_CONFIGS.push({ ...cfg, attribution, tree, effect });

describe("a rule below a member of a mount over a host object", () => {
	it.each(RULE_CONFIGS)(
		"$mode/$runtime/$isolation/$attribution/$tree: a $effect rule holds for reads and writes",
		async ({ attribution, tree, effect, ...cfg }) => {
			const rules = [{ caller: "reader.**", target: "tree.first.**:write", effect: "allow" }];
			for (const target of ["tree.first.hns.**", "tree.first.hns.**:write"]) rules.push({ caller: "reader.**", target, effect });
			const exports = await make(cfg, { policy: "allow", caller: { attribution }, rules });
			const seen = {};
			const act = async (view) => {
				for (const [name, keys] of Object.entries(MEMBERS)) seen[`read ${name}`] = await view.reader.go(keys);
				for (const [name, keys] of Object.entries(MEMBERS)) seen[`write ${name}`] = await view.reader.go(keys, "w");
			};
			await api.slothlet.context.run.self({}, async (view) => {
				if (tree !== "noTree") await view.slothlet.api.add("runOwn", OTHER);
				if (tree === "noTree" || tree === "ownTree") return act(view);
				await api.slothlet.context.run.self({}, async (inner) => {
					if (tree === "nestedOwn") await inner.slothlet.api.add("innerOwn", OTHER);
					await act(inner);
				});
			});
			for (const name of Object.keys(MEMBERS)) {
				expect([name, seen[`read ${name}`]]).toEqual([name, effect === "deny" ? "DENIED" : "s"]);
				// A frozen member takes no write under either rule.
				if (name === "frozen") expect(["DENIED", "TypeError"]).toContain(seen[`write ${name}`]);
				else expect([name, seen[`write ${name}`]]).toEqual([name, effect === "deny" ? "DENIED" : "w"]);
			}
			// A run opened in a partial run starts from the instance and has no tree of its own, so its writes reach it.
			const own = tree === "ownTree" || tree === "nestedOwn" || (tree === "nested" && cfg.isolation === "full");
			if (effect === "deny" || own)
				expect([exports.secret, exports.cfg.secret, exports.list[0].secret, exports.svc.secret]).toEqual(["s", "s", "s", "s"]);
		}
	);
});

describe("a method and a toJSON of a class instance after a write in a run", () => {
	it.each(RECEIVER_CONFIGS)("$mode/$runtime/$isolation/$tree/$site: a method reads the run's write", async (cfg) => {
		expect(await writtenInRun(cfg, Counted, (instance) => instance.get())).toBe(5);
	});

	// Without a tree of its own, a run under full isolation serializes from the instance itself.
	it.each(RECEIVER_CONFIGS.filter((cfg) => cfg.tree === "ownTree" || cfg.isolation === "partial"))(
		"$mode/$runtime/$isolation/$tree/$site: a toJSON reads the run's write",
		async (cfg) => {
			expect(await writtenInRun(cfg, Counted, (instance) => JSON.stringify(instance))).toBe('{"count":5}');
		}
	);

	// docs/CONTEXT-PROPAGATION.md, "`#private` methods": inside such a method, `this` reads and writes the instance, not
	// the run's snapshot. A partial run without a tree of its own has written the instance itself.
	it.each(RECEIVER_CONFIGS)(
		"$mode/$runtime/$isolation/$tree/$site: with a #private field, the method and toJSON read the instance's own member",
		async (cfg) => {
			const count = cfg.isolation === "partial" && cfg.tree === "noTree" ? 5 : 1;
			const seen = await writtenInRun(cfg, Sealed, (instance) => [instance.count, instance.get(), JSON.stringify(instance)]);
			expect(seen).toEqual([5, `3:${count}`, `{"p":3,"count":${count}}`]);
		}
	);
});

/**
 * Mount a member holding an instance, write the instance's public field in a run, and serialize the member.
 * @param {object} cfg - The configuration, with `tree`, `site`, `hold` and `reach`.
 * @param {Function} Type - The instance's class.
 * @returns {Promise<*>} The member's JSON in the run, parsed, and the instance found in it.
 */
async function serializedWithin(cfg, Type) {
	await make(cfg);
	const place = cfg.site === "mount" ? "held" : "fresh";
	if (cfg.site === "mount") api.tree.first.held = { x: 1 };
	await api.slothlet.api.add(`tree.first.${place}`, { default: () => 1, s: cfg.hold(new Type()) }, { id: "N" });
	let out;
	await api.slothlet.context.run.self({}, async (view) => {
		if (cfg.tree === "ownTree") await view.slothlet.api.add("runOwn", OTHER);
		const held = view.tree.first[place].s;
		cfg.reach(held).count = 5;
		out = cfg.reach(JSON.parse(JSON.stringify(held)));
	});
	return out;
}

/** A function whose members plain JS refuses writes to, and some it takes. */
function refusing() {
	const fn = () => 1;
	Object.defineProperty(fn, "own", { get: () => 1, configurable: true, enumerable: true });
	Object.defineProperty(fn, "ro", { value: 1, writable: false, configurable: true, enumerable: true });
	Object.setPrototypeOf(
		fn,
		Object.create(Function.prototype, {
			inherited: { get: () => 1, configurable: true },
			fixed: { value: 1, writable: false, configurable: true }
		})
	);
	fn.Kind = class {
		static get only() {
			return 1;
		}
	};
	const Plain = class {
		a = 1;
	};
	fn.closed = Object.preventExtensions(new Plain());
	return fn;
}

const REFUSED = [
	{ member: "an own getter-only member", write: (h) => (h.own = 2) },
	{ member: "an inherited getter-only member", write: (h) => (h.inherited = 2) },
	{ member: "a read-only member", write: (h) => (h.ro = 2) },
	{ member: "an inherited read-only member", write: (h) => (h.fixed = 2) },
	{ member: "a static getter-only member", write: (h) => (h.Kind.only = 2), full: /RUN_PROXY_WRITE_REFUSED/ },
	{ member: "a new member of a non-extensible instance", write: (h) => (h.closed.b = 2) }
];

const REFUSED_CONFIGS = [];
for (const cfg of CONFIGS) for (const site of ["mount", "fresh"]) for (const row of REFUSED) REFUSED_CONFIGS.push({ ...cfg, site, ...row });

/**
 * Add a function over a host object or at an unused path, and hand its view in a run with a tree of its own to `look`.
 * @param {object} cfg - The configuration, with `site`.
 * @param {Function} look - Uses the view of the function.
 * @returns {Promise<void>}
 */
async function inOwnTree(cfg, look) {
	await make(cfg);
	const place = cfg.site === "mount" ? "held" : "fresh";
	if (cfg.site === "mount") api.tree.first.held = { x: 1 };
	await api.slothlet.api.add(`tree.first.${place}`, { default: refusing() }, { id: "N" });
	await api.slothlet.context.run.self({}, async (view) => {
		await view.slothlet.api.add("runOwn", OTHER);
		look(view.tree.first[place]);
	});
}

describe("a write plain JS refuses, in a run with a tree of its own", () => {
	it.each(REFUSED_CONFIGS)(
		"$mode/$runtime/$isolation/$site: $member refuses the write (plain JS: TypeError)",
		async ({ write, full, ...cfg }) => {
			// Under full isolation a run cannot keep a copy of a class reached through the function, and says so.
			const refusal = cfg.isolation === "full" && full ? full : TypeError;
			await inOwnTree(cfg, (h) => expect(() => write(h)).toThrow(refusal));
		}
	);

	it.each(CONFIGS)("$mode/$runtime/$isolation: a read-only member the run deleted or redefined takes the write", async (cfg) => {
		for (const site of ["mount", "fresh"]) {
			await inOwnTree({ ...cfg, site }, (h) => {
				delete h.ro;
				h.ro = 2;
				expect(h.ro).toBe(2);
				Object.defineProperty(h, "own", { value: 1, writable: true, configurable: true });
				h.own = 3;
				expect(h.own).toBe(3);
			});
			await api.slothlet.shutdown();
		}
	});
});

/** A function and a class instance, each holding members plain JS does not let be deleted or redefined. */
function pinned(kind) {
	const value = kind === "function" ? () => 1 : new (class {})();
	Object.defineProperty(value, "pin", { value: 1, writable: false, configurable: false, enumerable: true });
	Object.defineProperty(value, "loose", { value: 1, writable: true, configurable: false, enumerable: true });
	return value;
}

const FIXED = [
	{ change: "a delete", apply: (h) => delete h.pin },
	{ change: "a delete of a writable member", apply: (h) => delete h.loose },
	{ change: "a delete after a write", apply: (h) => ((h.loose = 2), delete h.loose) },
	{ change: "a new value", apply: (h) => Object.defineProperty(h, "pin", { value: 2 }) },
	{ change: "making it writable", apply: (h) => Object.defineProperty(h, "pin", { writable: true }) },
	{ change: "making it configurable", apply: (h) => Object.defineProperty(h, "loose", { configurable: true }) },
	{ change: "hiding it", apply: (h) => Object.defineProperty(h, "loose", { enumerable: false }) },
	{ change: "an accessor over it", apply: (h) => Object.defineProperty(h, "loose", { get: () => 2 }) }
];

const FIXED_CONFIGS = [];
for (const cfg of CONFIGS)
	for (const site of ["mount", "fresh"])
		// A class instance added over a host object is merged with it rather than fronted: its members there are not asked.
		for (const kind of site === "mount" ? ["function"] : ["function", "instance"])
			for (const row of FIXED) FIXED_CONFIGS.push({ ...cfg, site, kind, ...row });

describe("a member its value holds non-configurable, in a run with a tree of its own", () => {
	it.each(FIXED_CONFIGS)("$mode/$runtime/$isolation/$site/$kind: $change is refused", async ({ apply, kind, ...cfg }) => {
		await make(cfg);
		const place = cfg.site === "mount" ? "held" : "fresh";
		if (cfg.site === "mount") api.tree.first.held = { x: 1 };
		await api.slothlet.api.add(`tree.first.${place}`, { default: pinned(kind) }, { id: "N" });
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const h = view.tree.first[place];
			expect(() => apply(h)).toThrow(TypeError);
			expect(h.pin).toBe(1);
			expect(() => Object.defineProperty(h, "pin", { value: 1 })).not.toThrow();
		});
	});
});

/** A value of each kind, holding one member plain JS lets be redefined freely and one it holds non-configurable. */
const KINDS = {
	function: () => () => 1,
	class: () => class {},
	instance: () => new (class {})(),
	object: () => ({})
};

function partly(kind) {
	const value = KINDS[kind]();
	Object.defineProperty(value, "free", { value: 1, writable: true, enumerable: true, configurable: true });
	Object.defineProperty(value, "loose", { value: 1, writable: true, enumerable: true, configurable: false });
	return value;
}

/** What a definition naming one attribute leaves: the refusal, or the member as it is then read and described. */
function partial(holder, key, attribute) {
	try {
		Object.defineProperty(holder, key, { [attribute]: false });
	} catch (error) {
		return { refused: error.constructor.name };
	}
	const { value, writable, enumerable } = Object.getOwnPropertyDescriptor(holder, key);
	return { read: holder[key], value, writable, enumerable };
}

const PARTIAL_CONFIGS = [];
for (const cfg of CONFIGS)
	for (const site of ["mount", "fresh"])
		for (const kind of Object.keys(KINDS))
			for (const attribute of ["writable", "enumerable", "configurable"])
				for (const key of ["free", "loose"]) {
					// A class instance or a plain object added over a host object is merged with it rather than fronted, and a plain
					// object's fixed member is described as one that may be hidden: neither asks the value's members.
					if (site === "mount" && (kind === "instance" || kind === "object")) continue;
					if (kind === "object" && key === "loose" && attribute === "enumerable") continue;
					PARTIAL_CONFIGS.push({ ...cfg, site, kind, attribute, key });
				}

describe("a definition naming one attribute, in a run with a tree of its own", () => {
	it.each(PARTIAL_CONFIGS)(
		"$mode/$runtime/$isolation/$site/$kind: { $attribute: false } on $key keeps the rest, as in plain JS",
		async ({ kind, attribute, key, ...cfg }) => {
			await make(cfg);
			const place = cfg.site === "mount" ? "held" : "fresh";
			if (cfg.site === "mount") api.tree.first.held = { x: 1 };
			const value = partly(kind);
			const before = Object.getOwnPropertyDescriptor(value, key);
			await api.slothlet.api.add(`tree.first.${place}`, { default: value }, { id: "N" });
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				expect(partial(view.tree.first[place], key, attribute)).toEqual(partial(partly(kind), key, attribute));
			});
			expect(Object.getOwnPropertyDescriptor(value, key)).toEqual(before);
		}
	);
});

/** A function or a class instance holding an accessor with a setter, a getter alone and a data member. */
function accessed(kind) {
	const value = KINDS[kind]();
	let stored = 1;
	Object.defineProperty(value, "pair", {
		get: () => stored,
		set: (next) => {
			stored = next;
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(value, "shown", { get: () => 2, enumerable: true, configurable: true });
	Object.defineProperty(value, "free", { value: 1, writable: true, enumerable: true, configurable: true });
	return value;
}

const REDEFINED = [
	{ name: "a getter and setter made fixed", key: "pair", descriptor: () => ({ configurable: false }) },
	{ name: "a new getter made fixed", key: "pair", descriptor: () => ({ get: () => 3, configurable: false }) },
	{ name: "a new getter", key: "pair", descriptor: () => ({ get: () => 3 }) },
	{ name: "a getter and setter hidden from listing", key: "pair", descriptor: () => ({ enumerable: false }) },
	{ name: "a value over a getter", key: "shown", descriptor: () => ({ value: 5, configurable: false }) },
	{ name: "a getter over a value", key: "free", descriptor: () => ({ get: () => 4, configurable: false }) }
];

/** What a definition leaves: the refusal, or the member as described, read, and read after a write it takes or refuses. */
function redefined(holder, key, descriptor) {
	try {
		Object.defineProperty(holder, key, descriptor);
	} catch (error) {
		return { refused: error.constructor.name };
	}
	const held = Object.getOwnPropertyDescriptor(holder, key);
	const read = holder[key];
	let write = "taken";
	try {
		holder[key] = 7;
	} catch (error) {
		write = error.constructor.name;
	}
	return {
		get: typeof held.get,
		set: typeof held.set,
		writable: held.writable,
		enumerable: held.enumerable,
		read,
		write,
		after: holder[key]
	};
}

const REDEFINED_CONFIGS = [];
for (const cfg of CONFIGS)
	for (const [site, kind] of [
		["mount", "function"],
		["fresh", "function"],
		["fresh", "instance"]
	])
		for (const row of REDEFINED) REDEFINED_CONFIGS.push({ ...cfg, site, kind, ...row });

describe("an accessor defined again, or over, in a run with a tree of its own", () => {
	it.each(REDEFINED_CONFIGS)(
		"$mode/$runtime/$isolation/$site/$kind: $name, as in plain JS",
		async ({ kind, key, descriptor, name: _, ...cfg }) => {
			await make(cfg);
			const place = cfg.site === "mount" ? "held" : "fresh";
			if (cfg.site === "mount") api.tree.first.held = { x: 1 };
			await api.slothlet.api.add(`tree.first.${place}`, { default: accessed(kind) }, { id: "N" });
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				expect(redefined(view.tree.first[place], key, descriptor())).toEqual(redefined(accessed(kind), key, descriptor()));
			});
		}
	);
});

describe("serializing what holds a class instance after a write in a run", () => {
	it.each(HELD_CONFIGS)("$mode/$runtime/$isolation/$tree/$site: an instance in $holder shows the run's write", async (cfg) => {
		expect(await serializedWithin(cfg, Counted)).toEqual({ count: 5 });
	});

	// docs/CONTEXT-PROPAGATION.md, "`#private` methods": such a method reads the instance, not the run's snapshot.
	it.each(HELD_CONFIGS)(
		"$mode/$runtime/$isolation/$tree/$site: with a #private field, an instance in $holder shows its own",
		async (cfg) => {
			const count = cfg.isolation === "partial" && cfg.tree === "noTree" ? 5 : 1;
			expect(await serializedWithin(cfg, Sealed)).toEqual({ p: 3, count });
		}
	);
});

describe("serializing a class instance outside any run", () => {
	it.each(CONFIGS)("$mode/$runtime/$isolation: a change a method made below a member read before is serialized", async (cfg) => {
		await make(cfg);
		await api.slothlet.api.add("tree.first.held", { default: () => 1, s: new Nested() }, { id: "N" });
		const instance = api.tree.first.held.s;
		expect(instance.o.b).toBe(1);
		await instance.bump();
		expect(JSON.stringify(instance)).toBe('{"o":{"b":7}}');
	});
});

describe("changes at a mount over a host object, in a run with a tree of its own", () => {
	it.each(CONFIGS)("$mode/$runtime/$isolation: the host's changes through api reach the instance and the run", async (cfg) => {
		await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const hns = view.tree.first.hns;
			api.tree.first.hns.own = 7;
			api.tree.first.hns.made = 7;
			api.tree.first.hns.cfg.a = 7;
			Object.defineProperty(api.tree.first.hns, "defined", { value: 7, writable: true, enumerable: true, configurable: true });
			delete api.tree.first.hns.dup;
			expect([hns.own, hns.made, hns.cfg.a, hns.defined, hns.dup]).toEqual([7, 7, 7, 7, undefined]);
		});
		const hns = api.tree.first.hns;
		expect([hns.own, hns.made, hns.cfg.a, hns.defined, hns.dup]).toEqual([7, 7, 7, 7, undefined]);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: the host's delete of a member the function holds reaches the instance", async (cfg) => {
		await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			delete api.tree.first.hns.own;
			expect("own" in view.tree.first.hns).toBe(false);
		});
		expect("own" in api.tree.first.hns).toBe(false);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a change below a member, through the view, stays in the run", async (cfg) => {
		const exports = await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const hns = view.tree.first.hns;
			Object.getOwnPropertyDescriptor(hns, "deep").value.a = 2;
			hns.helper.cfg.a = 2;
			hns.helper().a = 3;
			expect([hns.deep.a, hns.helper.cfg.a]).toEqual([2, 2]);
		});
		expect([exports.default.deep.a, exports.default.helper.cfg.a]).toEqual([1, 1]);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a delete through the view leaves the module's function as it was", async (cfg) => {
		const exports = await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const hns = view.tree.first.hns;
			delete hns.deep;
			delete hns.ro;
			expect([hns.deep, hns.ro]).toEqual([undefined, undefined]);
			hns.ro = 2;
			expect(hns.ro).toBe(2);
		});
		expect([exports.default.deep, exports.default.ro]).toEqual([{ a: 1 }, 1]);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a member the run fixes is read back", async (cfg) => {
		await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const hns = view.tree.first.hns;
			Object.defineProperty(hns, "pinned", { value: { a: 1 }, enumerable: true });
			expect(hns.pinned.a).toBe(1);
		});
		expect(api.tree.first.hns.pinned).toBeUndefined();
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a write on an object inheriting from the view lands on that object", async (cfg) => {
		await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const heir = Object.create(view.tree.first.hns);
			heir.own = 9;
			expect([Object.hasOwn(heir, "own"), heir.own, view.tree.first.hns.own]).toEqual([true, 9, 1]);
		});
		expect(api.tree.first.hns.own).toBe(1);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a class instance serialized in the run shows what the run wrote on it", async (cfg) => {
		const exports = await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const svc = view.tree.first.hns.svc;
			svc.secret = "w";
			svc.made = 5;
			expect(JSON.parse(JSON.stringify(svc))).toEqual({ secret: "w", made: 5 });
		});
		expect([exports.svc.secret, "made" in exports.svc]).toEqual(["s", false]);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a key the run deleted from a class instance isn't serialized", async (cfg) => {
		const exports = await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const svc = view.tree.first.hns.svc;
			delete svc.secret;
			expect([JSON.stringify(svc), "secret" in svc]).toEqual(["{}", false]);
		});
		expect(exports.svc.secret).toBe("s");
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: a member the run defined on a class instance is serialized", async (cfg) => {
		const exports = await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const svc = view.tree.first.hns.svc;
			Object.defineProperty(svc, "made", { value: 5, writable: true, enumerable: true, configurable: true });
			expect(JSON.parse(JSON.stringify(svc))).toEqual({ secret: "s", made: 5 });
		});
		expect("made" in exports.svc).toBe(false);
	});

	it.each(CONFIGS)("$mode/$runtime/$isolation: the view prints what a member holds", async (cfg) => {
		await make(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			expect(util.inspect(view.tree.first.hns.cfg)).toContain("secret: 's'");
		});
	});
});
