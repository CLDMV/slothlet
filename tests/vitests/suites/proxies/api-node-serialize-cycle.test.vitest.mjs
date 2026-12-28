/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-serialize-cycle.test.vitest.mjs
 *	@Date: 2026-12-21T16:01:11-08:00 (1797897671)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T14:49:46-08:00 (1798411786)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Serializing data that holds itself, directly or through another object or an array, never shows a
 * member the reader may not read: a `toJSON` result and a node's snapshot are handed to a module as a view that reads
 * each member under the rules for whoever reads it now, so a cycle closes on the view of the object being read, and the
 * member is absent wherever the value appears. A view passed on to another module is read as that module may read it:
 * under `"precise"` attribution the module it was made for and the reader both have to allow a member, and under
 * `"fast"` the reader alone decides. A getter or method of the instance runs on the instance itself, a write through
 * the view is held to the rules of a write to the node, and a `Map` inside it answers through the same rules. The
 * module that owns the data is handed the data. A node a reader kept earlier serializes as plain JavaScript does, and so
 * does every reader while the permission system is off or disabled.
 *
 * @description
 * The fixture's `owner` file exports a plain object whose own `toJSON` gives data holding itself, an exported class
 * instance that holds itself with no `toJSON` of its own, an own `toJSON` giving the same self-holding instance on
 * each call, an own `toJSON` giving data the array of its own holds, two objects cycling through each other, an
 * object its array holds, and a plain object held twice with no cycle at all. A reader the rules name and a writer
 * they do not serialize them through `self`, now and from a timer through a node they kept, in eager and lazy mode,
 * the async and live runtime, and under both attributions. Two more modules each have a member of their own left out,
 * and pass a view to each other as an argument, as a return value, through the host and from a timer. The expected
 * answers are plain JavaScript's on the same values with the member left out.
 * @module tests/vitests/suites/proxies/api-node-serialize-cycle
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_serialize_cycle");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const ATTRIBUTIONS = ["precise", "fast"];

const matrix = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => ATTRIBUTIONS.map((attribution) => ({ mode, runtime, attribution }))));

const OFF_MODES = ["off", "disabled"];
const offMatrix = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => OFF_MODES.map((permission) => ({ mode, runtime, permission }))));

const CYCLIC = ["owner.cfg", "owner.inst", "owner.cycled", "owner.ring", "owner.boxedValue"];
// `boxedValue`'s array member serializes through its node, which answers in two laps where plain JavaScript gives
// one, with nothing the reader may not read shown in either, so its keys are held to the
// plain-JS twin only through `JSON.stringify` and the cutting replacer.
const KEYED = ["owner.cfg", "owner.inst", "owner.cycled", "owner.ring"];
const PATHS = [...CYCLIC, "owner.holder"];

// `ring`'s two objects are each reached by two routes, so its deny names the member at every route to it; the twin
// then has the member gone wherever the value appears.
const DENIED = [
	"cfg.hidden",
	"inst.hidden",
	"cycled.hidden",
	"ring.**.hidden",
	"boxedValue.hidden",
	"holder.a.hidden",
	"boxResult.hidden",
	"flat.hidden",
	"mapped.hidden"
];
const ALL_EXPORTS = ["cfg", "inst", "cached", "cycled", "ring", "boxedValue", "holder", "boxResult", "flat", "mapped"];

/**
 * The owner file's exports, fresh from its own module import per tag, so a twin one check stripped stays stripped only
 * there.
 * @param {string} tag - A tag making the import its own module instance.
 * @returns {Promise<object>} The owner file's exports.
 */
const twin = (tag) => import(`${pathToFileURL(join(FIXTURE, "owner", "owner.mjs")).href}?cycle-twin-${tag}`);

/**
 * Run a check, answering what it returned, or the name of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Plain JavaScript's `JSON.stringify` of a value.
 * @param {*} value - The value.
 * @returns {string|{threw: string}} The JSON text, or the throw.
 */
const jsonOf = (value) => answer(() => JSON.stringify(value));

/**
 * Plain JavaScript's serialization of a value through a replacer that records the keys it is handed, and — when `cut`
 * names a key — answers a marker instead of the value at it, so the walk cannot follow it round the cycle.
 * @param {*} value - The value.
 * @param {string} [cut] - The key to cut.
 * @returns {{keys: string[], text?: string, threw?: string}} The keys, and the text or the throw.
 */
function probe(value, cut) {
	const keys = [];
	try {
		const text = JSON.stringify(value, (key, v) => {
			keys.push(key);
			return cut !== undefined && key === cut ? `<${cut}>` : v;
		});
		return { keys, text };
	} catch (error) {
		return { keys, threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Whether a plain JavaScript value holds itself again, directly or through the array of its own, and whether the
 * member left out is still on it or one step round its cycle — as the reader's `held` answers for the node.
 * @param {*} value - The value.
 * @returns {{self: boolean, listSelf: boolean|null, hidden: boolean, meHidden: boolean|null, listHidden: boolean|null}} The answers.
 */
function heldOf(value) {
	return {
		self: value.me === value,
		listSelf: value.list == null ? null : value.list[0] === value,
		hidden: "hidden" in value,
		meHidden: value.me == null ? null : "hidden" in value.me,
		listHidden: value.list == null ? null : "hidden" in value.list[0]
	};
}

/**
 * What reading the member left out gives, on a plain JavaScript value and one step round its cycle.
 * @param {*} value - The value.
 * @returns {{hidden: *, meHidden: *}} The answers, `null` where a member is gone.
 */
function readsOf(value) {
	return { hidden: value.hidden ?? null, meHidden: value.me?.hidden ?? null };
}

/**
 * The twin's value at a path, with the members the rules leave out taken off it.
 * @param {object} owner - The owner file's exports.
 * @param {string} path - The path below `owner`.
 * @returns {*} The value.
 */
function stripped(owner, path) {
	const name = path.slice("owner.".length);
	const value = owner[name];
	if (name === "cfg" || name === "cycled" || name === "ring" || name === "cached") {
		// An own `toJSON` gives a fresh value on each call, so stripping it leaves the owner's own untouched.
		const out = value.toJSON();
		delete out.hidden;
		if (name === "ring") {
			delete out.first.hidden;
			delete out.second.hidden;
		}
		return out;
	}
	if (name === "holder") {
		const copy = JSON.parse(JSON.stringify(value));
		delete copy.a.hidden;
		return copy;
	}
	delete value.hidden;
	return value;
}

describe.each(matrix)("serializing data that holds itself > $mode / $runtime / $attribution", ({ mode, runtime, attribution }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async (rules) => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution }, rules }
		});
		for (const name of ["owner", "reader", "writer"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const name of ["owner", "reader", "writer"]) await api[name];
		for (const name of ALL_EXPORTS) await api.owner[name];
		return api;
	};

	it("leaves a member the reader may not read out wherever the value appears round the cycle", async () => {
		const owner = await twin("keys");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		for (const path of KEYED) {
			const want = probe(stripped(owner, path));
			const got = await api.reader.replacer(path);
			expect(got.keys).toEqual(want.keys);
			expect(got.threw).toBe(want.threw);
		}
	});

	it("closes the cycle on the view of the object the node's toJSON gives", async () => {
		const owner = await twin("held");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		for (const path of ["owner.cfg", "owner.inst", "owner.cycled"]) {
			const want = heldOf(stripped(owner, path));
			expect(await api.reader.held(path)).toEqual(want);
		}
		expect(await api.reader.reads("owner.cfg")).toEqual(readsOf(stripped(owner, "owner.cfg")));
	});

	it("answers JSON.stringify and a cutting replacer as plain JavaScript does", async () => {
		const owner = await twin("plain");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		for (const path of CYCLIC) expect(await api.reader.json(path)).toEqual(jsonOf(stripped(owner, path)));
		// The holder's shared object has no cycle: what the reader may not read is left out at `a` and shown at `b`,
		// each path answering for itself.
		const holder = stripped(owner, "owner.holder");
		expect(await api.reader.json("owner.holder")).toBe(jsonOf(holder));
		for (const path of ["owner.cfg", "owner.ring", "owner.boxedValue"]) {
			const cut = path === "owner.ring" ? "peer" : path === "owner.boxedValue" ? "list" : "me";
			const want = probe(stripped(owner, path), cut);
			expect(await api.reader.replacer(path, cut)).toEqual(want);
		}
	});

	it("serializes everything for a module the rules do not name, and the same from a node kept earlier", async () => {
		const owner = await twin("writer");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		for (const path of PATHS) {
			expect(await api.writer.json(path)).toEqual(jsonOf(owner[path.slice("owner.".length)]));
			await api.writer.keep(path);
			expect(await api.writer.later(path)).toEqual(jsonOf(owner[path.slice("owner.".length)]));
		}
	});

	it("refuses a write through a `toJSON` result to a module that does not own the data, and reads `#private` state", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		const want = { n: 1, wrote: { threw: "LOOSE_SET_NOT_OWNED" } };
		expect(await api.reader.raw("owner.cached")).toEqual(want);
		expect(await api.writer.raw("owner.cached")).toEqual(want);
	});

	it("lets the owning module write through what its own node's `toJSON` gives", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		expect(await api.owner.writeBack("boxResult")).toEqual({ wrote: 7, own: 7 });
	});

	it("leaves a denied member absent from what a `toJSON` gives: not read, not listed, not in JSON, not named by a replacer", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		const want = { read: undefined, has: false, keys: ["a"], json: '{"a":1}', replaced: '{"a":1}' };
		expect(await api.reader.shape("owner.flat")).toEqual(want);
		// A module no rule names is handed everything.
		expect(await api.writer.called("owner.flat")).toBe('{"a":1,"hidden":"H"}');
	});

	it("runs a `#private` getter and method on the instance a `toJSON` gave, with the denied member absent", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		expect(await api.reader.boxed("owner.boxResult")).toEqual({ n: 1, bumped: 2, after: 2, read: undefined, keys: ["pub"] });
	});

	it("closes a cycle through a `Map` in the result on the same object", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		expect(await api.reader.mapGet("owner.mapped")).toEqual({ read: undefined, entryRead: undefined, closes: true });
	});

	it("hands the host the plain object, every member in it", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		const out = api.owner.boxResult.toJSON();
		expect(Object.keys(out)).toEqual(["pub", "hidden"]);
		expect(out.n).toBe(1);
		expect(api.owner.flat.toJSON()).toEqual({ a: 1, hidden: "H" });
		expect(JSON.stringify(api.owner.flat)).toBe('{"a":1,"hidden":"H"}');
	});

	it("answers the same inside a `context.run`", async () => {
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		const inside = await api.slothlet.context.run({ tag: "x" }, () => api.reader.shape("owner.flat"));
		expect(inside).toEqual({ read: undefined, has: false, keys: ["a"], json: '{"a":1}', replaced: '{"a":1}' });
		const boxed = await api.slothlet.context.run({ tag: "x" }, () => api.reader.boxed("owner.boxResult"));
		expect(boxed).toEqual({ n: 1, bumped: 2, after: 2, read: undefined, keys: ["pub"] });
	});

	it("serializes a node the reader kept earlier as plain JavaScript does", async () => {
		const owner = await twin("kept");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		for (const path of PATHS) {
			await api.reader.keep(path);
			expect(await api.reader.later(path)).toEqual(jsonOf(stripped(owner, path)));
		}
	});
});

describe.each(offMatrix)("serializing with the permission system $permission > $mode / $runtime", ({ mode, runtime, permission }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async () => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: permission,
				policy: "allow",
				rules: DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" }))
			}
		});
		for (const name of ["owner", "reader", "writer"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const name of ["owner", "reader", "writer"]) await api[name];
		for (const name of ALL_EXPORTS) await api.owner[name];
		return api;
	};

	it("serializes every member for every reader, as plain JavaScript does", async () => {
		const owner = await twin(`off-${permission}`);
		await build();
		for (const path of CYCLIC) expect(await api.reader.json(path)).toEqual(jsonOf(owner[path.slice("owner.".length)]));
		expect(await api.reader.json("owner.holder")).toBe(jsonOf(owner.holder));
	});

	it("hands a `toJSON` result over whole: the member is there, a write lands, and `#private` state reads", async () => {
		await build();
		expect(await api.reader.shape("owner.flat")).toEqual({
			read: "H",
			has: true,
			keys: ["a", "hidden"],
			json: '{"a":1,"hidden":"H"}',
			replaced: '{"a":1,"hidden":"H"}'
		});
		expect(await api.reader.boxed("owner.boxResult")).toEqual({ n: 1, bumped: 2, after: 2, read: "H", keys: ["pub", "hidden"] });
		expect(await api.reader.raw("owner.cached")).toEqual({ n: 1, wrote: 42 });
		expect(await api.reader.mapGet("owner.mapped")).toEqual({ read: "H", entryRead: "H", closes: true });
	});

	it("gives the host the plain instance", async () => {
		await build();
		const out = api.owner.boxResult.toJSON();
		expect(Object.keys(out)).toEqual(["pub", "hidden"]);
		expect(out.n).toBe(1);
	});
});

const SPLIT = {
	data: () => ({ a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } }),
	rules: [
		{ caller: "moda.**", target: "owner.**.aOnly", effect: "deny" },
		{ caller: "modb.**", target: "owner.**.bOnly", effect: "deny" },
		{ caller: "modb.**", target: "owner.**.hidden", effect: "deny" }
	],
	denies: { moda: ["aOnly"], modb: ["bOnly", "hidden"] }
};

/**
 * The split data with the members named taken off it, here and in the object it holds.
 * @param {string[]} denied - The members left out.
 * @returns {object} The data.
 */
function shown(denied) {
	const out = SPLIT.data();
	for (const key of denied) {
		delete out[key];
		delete out.deep[key];
	}
	return out;
}

/**
 * What a module shows of data with the members named left out, as the fixture's `look` answers it.
 * @param {string[]} denied - The members left out.
 * @returns {object} The answers.
 */
function looks(denied) {
	const value = shown(denied);
	return {
		read: { a: value.a, aOnly: value.aOnly, bOnly: value.bOnly, hidden: value.hidden, deep: value.deep?.hidden },
		has: { aOnly: "aOnly" in value, bOnly: "bOnly" in value },
		keys: Object.keys(value),
		json: JSON.stringify(value)
	};
}

/**
 * What a module reading a view another module made is shown: under `"precise"` both modules' rules apply, and under
 * `"fast"` the reader's alone.
 * @param {string} reader - The module reading.
 * @param {string} made - The module the view was made for.
 * @param {string} attribution - The attribution.
 * @returns {string[]} The members left out.
 */
function left(reader, made, attribution) {
	return attribution === "precise" ? [...new Set([...SPLIT.denies[reader], ...SPLIT.denies[made]])] : SPLIT.denies[reader];
}

describe.each(matrix)("a view read by whoever holds it > $mode / $runtime / $attribution", ({ mode, runtime, attribution }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async (rules = SPLIT.rules) => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution }, rules }
		});
		for (const name of ["owner", "reader", "writer", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const name of ["owner", "reader", "writer", "moda", "modb"]) await api[name];
		for (const name of ["split", "plain", "flat", "fnResult", "ownMapped", "mapped", "cfg"]) await api.owner[name];
		return api;
	};

	const PAIRS = [
		["moda", "modb"],
		["modb", "moda"]
	];

	it("reads a view made for one module as the module it is passed to may read it, as an argument", async () => {
		await build();
		for (const [made, reader] of PAIRS) expect(await api[made].pass(reader)).toEqual(looks(left(reader, made, attribution)));
	});

	it("reads a view made for one module as the module it is returned to may read it", async () => {
		await build();
		for (const [made, reader] of PAIRS) expect(await api[reader].take(made)).toEqual(looks(left(reader, made, attribution)));
	});

	it("reads a view the host relays from one module to another as the module it reaches may read it", async () => {
		await build();
		for (const [made, reader] of PAIRS) {
			const view = await api[made].make();
			expect(await api[reader].look(view)).toEqual(looks(left(reader, made, attribution)));
		}
	});

	it("reads a view from a timer as the module it was passed to may read it", async () => {
		await build();
		for (const [made, reader] of PAIRS) {
			const view = await api[made].make();
			expect(await api[reader].later(view)).toEqual(looks(left(reader, made, attribution)));
		}
	});

	it("leaves a module reading the view it made with only its own rules applied", async () => {
		await build();
		for (const name of ["moda", "modb"]) {
			await api[name].holdOwn();
			expect(await api[name].heldLook()).toEqual(looks(SPLIT.denies[name]));
		}
	});

	it("decides a view a module holds again after a rule is added and removed", async () => {
		await build();
		await api.moda.holdOwn();
		const before = await api.moda.heldLook();
		expect(before.keys).toEqual(["a", "bOnly", "hidden", "deep"]);
		const id = api.slothlet.permissions.rules.add({ caller: "moda.**", target: "owner.split.a", effect: "deny" });
		expect((await api.moda.heldLook()).keys).toEqual(["bOnly", "hidden", "deep"]);
		expect((await api.moda.heldLook()).read.a).toBeUndefined();
		api.slothlet.permissions.rules.remove(id);
		expect(await api.moda.heldLook()).toEqual(before);
	});

	it("decides a view a module holds again when a rule's condition changes with no rule changed", async () => {
		const gate = { on: false };
		await build([...SPLIT.rules, { caller: "moda.**", target: "owner.split.a", effect: "deny", condition: () => gate.on }]);
		await api.moda.holdOwn();
		expect((await api.moda.heldLook()).read.a).toBe(1);
		gate.on = true;
		expect((await api.moda.heldLook()).read.a).toBeUndefined();
		gate.on = false;
		expect((await api.moda.heldLook()).read.a).toBe(1);
	});

	it("decides a view a module holds again after a principal a rule needs is revoked", async () => {
		await build([
			...SPLIT.rules,
			{ caller: "modb.**", target: "moda.heldLook", effect: "allow", requires: ["roles"] },
			{
				caller: "moda.**",
				target: "owner.split.a",
				effect: "deny",
				requires: ["roles"],
				condition: (ctx, { principals }) => principals.roles.banned === true
			}
		]);
		api.slothlet.permissions.principal.register("roles", { key: () => "u", resolve: () => ({ banned: true }) });
		await api.moda.holdOwn();
		await api.modb.askHeld();
		expect((await api.modb.askHeld()).read.a).toBeUndefined();
		api.slothlet.permissions.principal.unregister("roles");
		expect((await api.modb.askHeld()).read.a).toBe(1);
	});

	it("clones what a `toJSON` gives, and a node's snapshot, as plain JavaScript clones the members the reader may read", async () => {
		const owner = await twin("clone");
		await build([
			...SPLIT.rules,
			{ caller: "moda.**", target: "owner.**.hidden", effect: "deny" },
			{ caller: "reader.**", target: "owner.**.hidden", effect: "deny" }
		]);
		expect(await api.moda.clone("split")).toEqual(structuredClone(shown(["aOnly", "hidden"])));
		expect(await api.moda.clone("plain")).toEqual({ a: 1, deep: { x: 1 } });
		const want = owner.cfg.toJSON();
		delete want.hidden;
		expect(await api.reader.clone("owner.cfg")).toEqual(structuredClone(want));
		const mapped = owner.ownMapped.toJSON();
		delete mapped.hidden;
		mapped.m.delete("hidden");
		expect(await api.reader.clone("owner.ownMapped")).toEqual(structuredClone(mapped));
	});

	it("answers a `Map`'s `get` through the view for an object with a `toJSON` of its own and for a class", async () => {
		await build([{ caller: "reader.**", target: "owner.**.hidden", effect: "deny" }]);
		const want = { hidden: undefined, pub: "MP", closes: true, entryHidden: undefined, brand: true, brandHidden: undefined };
		expect(await api.reader.entries("owner.ownMapped")).toEqual(want);
		expect(await api.reader.entries("owner.mapped")).toEqual(want);
	});

	it("hands the module that owns the data the data itself, and refuses a module that does not own it", async () => {
		const owner = await twin("owns");
		await build([{ caller: "reader.**", target: "owner.**.hidden", effect: "deny" }]);
		expect(await api.owner.ownWrites("flat")).toEqual(owner.exercise(owner.flat.toJSON()));
		const refused = { threw: "LOOSE_SET_NOT_OWNED" };
		expect(await api.reader.exercise("owner.flat")).toEqual({ define: refused, defineFixed: refused, proto: refused, freeze: refused });
	});

	it("refuses a call of a function a `toJSON` result holds to a module the rules deny it", async () => {
		await build([{ caller: "reader.**", target: "owner.fnResult.fn", effect: "deny" }]);
		expect(await api.reader.callFn("owner.fnResult")).toEqual({ threw: "PERMISSION_DENIED" });
		expect(await api.writer.callFn("owner.fnResult")).toBe("ran");
	});
});

const RUN_SOURCES = [
	{ name: "snap", written: true },
	{ name: "snap", written: false },
	{ name: "split", written: false }
];

describe.each(matrix)("a view made in a run > $mode / $runtime / $attribution", ({ mode, runtime, attribution }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async (rules = SPLIT.rules, warm = true) => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution }, rules }
		});
		for (const name of ["owner", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		if (warm) {
			for (const name of ["owner", "moda", "modb"]) await api[name];
			for (const name of ["split", "snap"]) await api.owner[name];
		}
		return api;
	};

	const run = (fn) => api.slothlet.context.run({ tag: "x" }, fn);
	// What the host writes at the node in the run, the same value it holds, so the data keeps its shape.
	const touch = ({ name, written }) => {
		if (written) api.owner[name].a = 1;
	};

	const PAIRS = [
		["moda", "modb"],
		["modb", "moda"]
	];

	describe.each(RUN_SOURCES)("$name, written in the run: $written", (source) => {
		const { name } = source;

		it("reads a view one module made in the run as the module it is passed to may read it", async () => {
			await build();
			for (const [made, reader] of PAIRS) {
				const got = await run(async () => {
					touch(source);
					return api[made].pass(reader, name);
				});
				expect(got).toEqual(looks(left(reader, made, attribution)));
			}
		});

		it("reads a view one module made in the run as the module it is returned to may read it", async () => {
			await build();
			for (const [made, reader] of PAIRS) {
				const got = await run(async () => {
					touch(source);
					return api[reader].take(made, name);
				});
				expect(got).toEqual(looks(left(reader, made, attribution)));
			}
		});

		it("reads a view the host relays inside the run as the module it reaches may read it", async () => {
			await build();
			for (const [made, reader] of PAIRS) {
				const got = await run(async () => {
					touch(source);
					const view = await api[made].make(name);
					return api[reader].look(view);
				});
				expect(got).toEqual(looks(left(reader, made, attribution)));
			}
		});

		it("reads a view a run left behind as the module it reaches after the run may read it, and in another run", async () => {
			await build();
			for (const [made, reader] of PAIRS) {
				const view = await run(async () => {
					touch(source);
					return api[made].make(name);
				});
				expect(await api[reader].look(view)).toEqual(looks(left(reader, made, attribution)));
				expect(await run(() => api[reader].look(view))).toEqual(looks(left(reader, made, attribution)));
				expect(await api[reader].later(view)).toEqual(looks(left(reader, made, attribution)));
			}
		});

		it("reads what a module's `toJSON` function gives as the module that calls it read as it may, the module that read the function too under `precise`", async () => {
			await build();
			for (const [read, caller] of PAIRS) {
				const got = await run(async () => {
					touch(source);
					const fn = await api[read].fnOf(name);
					return api[caller].callFn(fn);
				});
				expect(got).toEqual(looks(left(caller, read, attribution)));
			}
		});

		it("reads a result the host made in the run, and outside it, as the module it reaches may read it", async () => {
			await build();
			for (const reader of ["moda", "modb"]) {
				const inside = await run(async () => {
					touch(source);
					return api[reader].look(api.owner[name].toJSON());
				});
				expect(inside).toEqual(looks(SPLIT.denies[reader]));
				expect(await api[reader].look(api.owner[name].toJSON())).toEqual(looks(SPLIT.denies[reader]));
			}
		});

		it("reads a view made in a run nested in another as the module it reaches inside it and in the outer run may read it", async () => {
			await build();
			for (const [made, reader] of PAIRS) {
				const view = await run(() =>
					api.slothlet.context.run({ tag: "inner" }, async () => {
						touch(source);
						const madeHere = await api[made].make(name);
						expect(await api[reader].look(madeHere)).toEqual(looks(left(reader, made, attribution)));
						return madeHere;
					})
				);
				expect(await api[reader].look(view)).toEqual(looks(left(reader, made, attribution)));
			}
		});

		it("loads a module the view's flow reaches first and decides its data for the reader it hands the view to", async () => {
			await build(undefined, false);
			for (const [made, reader] of PAIRS) {
				const got = await run(async () => api[made].pass(reader, name));
				expect(got).toEqual(looks(left(reader, made, attribution)));
			}
		});
	});

	it("hands the host every member of what a module made in a run, under both attributions", async () => {
		await build();
		const viewed = await run(async () => api.moda.make("snap"));
		const expected = attribution === "precise" ? shown(SPLIT.denies.moda) : SPLIT.data();
		expect(JSON.stringify(viewed)).toBe(JSON.stringify(expected));
	});

	it("hands a module the plain object while read gating is off, and filters again once it is on", async () => {
		await build();
		await run(async () => api.moda.holdOwn());
		const before = await api.moda.heldLook();
		expect(before.keys).toEqual(["a", "bOnly", "hidden", "deep"]);
		api.slothlet.permissions.control.gating.read(false);
		expect(await api.moda.heldLook()).toEqual(looks([]));
		api.slothlet.permissions.control.gating.read(true);
		expect(await api.moda.heldLook()).toEqual(before);
	});
});

describe.each(matrix)(
	"a view made in a run by a file of the root module > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		const build = async () => {
			api = await slothlet({
				base: resolve("api_tests/api_test_serialize_run_root"),
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution },
					rules: [
						{ caller: "ra.**", target: "data.**.aOnly", effect: "deny" },
						{ caller: "rb.**", target: "data.**.bOnly", effect: "deny" },
						{ caller: "rb.**", target: "data.**.hidden", effect: "deny" },
						{ caller: "rb.**", target: "rootprim", effect: "deny" }
					]
				}
			});
			await api.data.snap;
			return api;
		};

		it("reads a view one file made in the run as the file it is passed to may read it", async () => {
			await build();
			const denies = { ra: ["aOnly"], rb: ["bOnly", "hidden"] };
			for (const [made, reader] of [
				["ra", "rb"],
				["rb", "ra"]
			]) {
				const out = await api.slothlet.context.run({}, async () => {
					api.data.snap.a = 1;
					return api[made].pass(reader);
				});
				const missing = attribution === "precise" ? [...new Set([...denies[reader], ...denies[made]])] : denies[reader];
				const value = { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };
				for (const key of missing) {
					delete value[key];
					delete value.deep[key];
				}
				expect(out.keys).toEqual(Object.keys(value));
				expect(out.json).toBe(JSON.stringify(value));
			}
		});

		it("leaves a root file's own primitive out of the root's JSON for a file the rules refuse it, however the view is made", async () => {
			await build();
			const answers = async () => {
				// A view of the root one file made and handed to the other leaves the denied primitive out.
				const handed = await api.ra.passRoot("rb");
				expect(handed.keys).not.toContain("rootprim");
				expect(JSON.parse(handed.json).rootprim).toBeUndefined();
				// The file's own JSON text of the root leaves it out too, and the file allowed it reads it.
				expect(JSON.parse(await api.rb.rootJson()).rootprim).toBeUndefined();
				expect(JSON.parse(await api.ra.rootJson()).rootprim).toBe("S");
			};
			await answers();
			await api.slothlet.context.run({}, answers);
		});
	}
);

describe.each(matrix)(
	"the walk takes the data a run holds, and the view decides it > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		const build = async (rules) => {
			api = await slothlet({
				base: join(FIXTURE, "host"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", caller: { attribution }, rules }
			});
			for (const name of ["owner", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
			for (const name of ["owner", "moda", "modb"]) await api[name];
			for (const name of [
				"hooked",
				"counted",
				"virtual",
				"pxnode",
				"cfg2",
				"cfg3",
				"mt",
				"hosted",
				"acc",
				"accInh",
				"plain",
				"stored",
				"split"
			])
				await api.owner[name];
			return api;
		};

		const run = (fn) => api.slothlet.context.run({ tag: "w" }, fn);
		const deny = (caller, target) => ({ caller, target, effect: "deny" });
		// What `look` answers for a view over data: the members it reads that the data does not hold read as
		// `undefined` and are not listed, and no member the data holds is named by `has` beyond these.
		const lookOf = (read, keys, json) => ({
			read: { a: undefined, aOnly: undefined, bOnly: undefined, hidden: undefined, deep: undefined, ...read },
			has: { aOnly: false, bOnly: false },
			keys,
			json
		});

		it("refuses a read the getter a walk runs makes, as the module the walk runs it for is refused it", async () => {
			await build([deny("moda.**", "owner.hooked.hidden")]);
			// Outside a run and inside one, the callback's read throws while the walk runs the getter for the module
			// serializing: nothing is allowed by path.
			expect(answer(() => api.moda.hookRead())).toEqual({ threw: "PERMISSION_DENIED" });
			expect(await run(async () => answer(() => api.moda.hookRead()))).toEqual({ threw: "PERMISSION_DENIED" });
		});

		it("leaves a getter the module serializing is refused out for every reader, and never runs it", async () => {
			await build([deny("moda.**", "owner.counted.g")]);
			const made = await run(async () => api.moda.make("counted"));
			// The module making the view sees no getter, and the getter's own counter shows it never ran for it.
			expect(await api.moda.look(made)).toEqual(lookOf({ hidden: "H" }, ["pub", "hidden"], '{"pub":1,"hidden":"H"}'));
			expect(await api.moda.count()).toBe(0);
			// A reader it is handed to sees no getter either: whoever makes the call counts, and it was refused.
			expect(await api.modb.look(made)).toEqual(lookOf({ hidden: "H" }, ["pub", "hidden"], '{"pub":1,"hidden":"H"}'));
		});

		it("decides a getter member for the read of its path and the call of the object that holds it", async () => {
			await build([deny("modb.**", "owner.counted:call")]);
			const made = await api.moda.make("counted");
			// The maker sees the getter's answer; a reader with the read but not the call of the holder does not.
			expect(await api.moda.look(made)).toEqual(lookOf({ hidden: "H" }, ["pub", "hidden", "g"], '{"pub":1,"hidden":"H","g":"G"}'));
			expect(await api.modb.look(made)).toEqual(lookOf({ hidden: "H" }, ["pub", "hidden"], '{"pub":1,"hidden":"H"}'));
			// The reader's own walk of the node answers the same, and the getter never runs for it.
			const before = await api.moda.count();
			expect(await api.modb.json("owner.counted")).toBe('{"pub":1,"hidden":"H"}');
			expect(await api.moda.count()).toBe(before);
		});

		it("leaves a getter out of the listing when a deny refuses the call of its own path", async () => {
			await build([deny("moda.**", "owner.counted.g:call")]);
			// PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller": a getter is listed only to a caller whose rules allow both the read and the call of
			// its path — a level with the read and not the call leaves it out, and the listing runs nothing of it.
			const before = await api.moda.count();
			expect(await api.moda.keys("owner.counted")).toEqual(["pub", "hidden"]);
			expect(await api.moda.json("owner.counted")).toBe('{"pub":1,"hidden":"H"}');
			expect(await api.moda.count()).toBe(before);
		});

		it("leaves a getter of a class's prototype out for a reader the rules refuse the call of its holder", async () => {
			await build([deny("modb.**", "owner.accInh:call")]);
			const made = await api.moda.make("accInh");
			expect(await api.modb.look(made)).toEqual(lookOf({ hidden: "H" }, ["pub", "hidden"], '{"pub":1,"hidden":"H"}'));
		});

		it("lists a member that is a module's own Proxy in a view under an exact call deny on the object that holds it", async () => {
			await build([deny("modb.**", "owner.pxnode:call")]);
			const made = await api.moda.make("pxnode");
			// An exact deny covers the path it names alone: the member reads, so it is listed.
			expect(await api.modb.look(made)).toEqual(lookOf({ a: 1 }, ["a", "p"], '{"a":1,"p":{"secret":"SECRET","b":2}}'));
		});

		it("ignores what a caller hands a toJSON beside its key, and fills none of its results map", async () => {
			await build();
			const got = await run(async () => api.moda.third("split"));
			expect(got.size).toBe(0);
			// `build()` here has no rules, so nothing is denied and the whole split is shown.
			expect(await api.modb.look(got.value)).toEqual(looks([]));
			const outside = api.moda.third("split");
			expect(outside.size).toBe(0);
		});

		it("decides a Proxy's keys by path before Get runs, so a refused reader runs no trap of it", async () => {
			await build([deny("moda.**", "owner.virtual.virt.0")]);
			// Outside a run, the element the rules refuse is absent, and JSON writes null for it, as it writes null for
			// an element that reads undefined. Inside a run the walk raises the refusal instead, which is its own
			// issue.
			expect(await api.moda.json("owner.virtual")).toBe('{"virt":[null]}');
			// A module the rules do not name, and the host, are shown what the get trap answers.
			expect(await api.modb.json("owner.virtual")).toBe('{"virt":["SECRET"]}');
			expect(JSON.stringify(api.owner.virtual)).toBe('{"virt":["SECRET"]}');
		});

		it("refuses a member of a Proxy by its own path, whatever its descriptor or its get says", async () => {
			await build([deny("moda.**", "owner.pxnode.p.secret")]);
			// The node's snapshot, outside a run and inside one.
			expect(await api.moda.json("owner.pxnode")).toBe('{"a":1,"p":{"b":2}}');
			expect(await run(async () => api.moda.json("owner.pxnode"))).toBe('{"a":1,"p":{"b":2}}');
			// The `toJSON` result, and reading the member off it. The result's members are decided where the result is
			// named, so the deny that names the Proxy's own path in the tree does not reach into it.
			expect(await api.moda.json("owner.cfg2")).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
			const made = await api.moda.make("cfg2");
			expect(await api.moda.look(made)).toEqual(lookOf({ a: 1 }, ["a", "p"], '{"a":1,"p":{"secret":"SECRET","b":2}}'));
		});

		it("refuses a member of a Proxy in a toJSON result by its own path, decided before Get runs", async () => {
			await build([deny("moda.**", "owner.cfg2.p.secret")]);
			expect(await api.moda.json("owner.cfg2")).toBe('{"a":1,"p":{"b":2}}');
			expect(await run(async () => api.moda.json("owner.cfg2"))).toBe('{"a":1,"p":{"b":2}}');
		});

		it("shows a Map entry that is the module's own Proxy an exact deny on its own path leaves alone", async () => {
			await build([deny("moda.**", "owner.cfg3.m.k")]);
			// The entry is decided as an own-key member is: the deny on the Proxy's own path covers it alone, so the
			// entry is there and its members are decided fresh (#1994 own-path rule).
			const made = await api.moda.make("cfg3");
			expect(made.m.has("k")).toBe(true);
			expect(JSON.stringify(made.m.get("k"))).toBe('{"secret":"SECRET","b":2}');
			const inside = await run(async () => JSON.stringify((await api.moda.make("cfg3")).m.get("k")));
			expect(inside).toBe('{"secret":"SECRET","b":2}');
		});

		it("shows the members under a Proxy an exact deny on its own path leaves alone", async () => {
			await build([deny("moda.**", "owner.pxnode.p")]);
			// The deny covers the Proxy's own path alone: the members under it are shown, as a function's own path's deny
			// leaves reads under it alone.
			expect(await api.moda.json("owner.pxnode")).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
			expect(await run(async () => api.moda.json("owner.pxnode"))).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
		});

		it("lists a member that is the module's own Proxy an exact deny on its own path leaves alone", async () => {
			await build([deny("moda.**", "owner.pxnode.p")]);
			// The listing decides the member as the serialization does: the deny covers the Proxy's own path alone, so the
			// member is listed, and what the Proxy answers is decided fresh once it is read (#1994 own-path rule).
			expect(await api.moda.keys("owner.pxnode")).toEqual(["a", "p"]);
			expect(await run(async () => api.moda.keys("owner.pxnode"))).toEqual(["a", "p"]);
		});

		it("leaves a member that is the module's own Proxy out of a listing nothing beneath it is allowed", async () => {
			await build([deny("moda.**", "owner.pxnode.p.**")]);
			// Nothing beneath the Proxy may be read, so the member that holds it is left out, as the serialization leaves
			// it out of the JSON (#1994 own-path rule).
			expect(await api.moda.keys("owner.pxnode")).toEqual(["a"]);
			expect(await run(async () => api.moda.keys("owner.pxnode"))).toEqual(["a"]);
		});

		it("lists a member that is the module's own Proxy under an exact call deny on the object that holds it, as it reads it", async () => {
			await build([deny("moda.**", "owner.pxnode:call")]);
			// The deny covers the path it names alone, so the member reads and is listed (#1994).
			expect(await api.moda.keys("owner.pxnode")).toEqual(["a", "p"]);
			expect(await run(async () => api.moda.keys("owner.pxnode"))).toEqual(["a", "p"]);
		});

		it("runs none of the module's own Proxy's traps to decide a listing", async () => {
			await build([deny("moda.**", "owner.pxnode.p.**")]);
			// The consult decides the member by path alone: no descriptor of the Proxy itself is asked and none of its
			// traps runs, so what it answers stays unknown until the reader is handed it (#1994).
			const before = await api.owner.pxRunsOf();
			expect(await api.moda.keys("owner.pxnode")).toEqual(["a"]);
			expect(await api.owner.pxRunsOf()).toBe(before);
		});

		it("hides everything under a Proxy a path.** deny names", async () => {
			await build([deny("moda.**", "owner.pxnode.p.**")]);
			// Nothing beneath the Proxy may be read, so the member that holds it is left out (PERMISSIONS.md, "Read-Level Gating").
			expect(await api.moda.json("owner.pxnode")).toBe('{"a":1}');
			expect(await run(async () => api.moda.json("owner.pxnode"))).toBe('{"a":1}');
		});

		it("answers a method of a view with the view the object it returns stands for", async () => {
			await build([deny("moda.**", "owner.mt.hidden")]);
			// A method that returns the object it was called on hands back the view, so a cycle through it closes as plain
			// JavaScript's does, and the members the reader may not read stay out of it.
			const made = await api.moda.make("mt");
			// The host reads what moda made: under `fast` only the reader counts, and the host is denied nothing.
			expect(answer(() => made.me().hidden)).toBe(attribution === "precise" ? undefined : "H");
			expect(answer(() => JSON.stringify(made.me()))).toBe(attribution === "precise" ? '{"a":1}' : '{"a":1,"hidden":"H"}');
			// Handed on, the reader it is passed to is answered as it may read it: the maker's refusal holds under
			// `precise`, and the reader alone decides under `fast`.
			const handed = await run(async () => api.moda.pass("modb", "mt"));
			expect(handed.read.hidden).toBe(attribution === "precise" ? undefined : "H");
		});

		it("answers a method a run wrote at a node with the view the object it returns stands for", async () => {
			await build([deny("modb.**", "owner.hosted.hidden")]);
			// The host's write goes through the run's view, so the run holds it and the maker sees it.
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.me = function () {
					return this;
				};
				return api.modb.make("hosted");
			});
			expect(answer(() => made.me().hidden)).toBe(attribution === "precise" ? undefined : "H");
			expect(answer(() => JSON.stringify(made.me()))).toBe(attribution === "precise" ? '{"a":1}' : '{"a":1,"hidden":"H"}');
		});

		it("decides a nested node at the path of the node it stands for, for the reader that made the view", async () => {
			await build([deny("modb.**", "owner.plain.hidden")]);
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.ref = api.owner.plain;
				return api.modb.make("hosted");
			});
			// The nested node's members are decided where the node is named, not under the member that holds it: the
			// member the rules refuse at the node's own path is absent, and the holder's own member is shown.
			expect(await api.modb.look(made)).toEqual(
				lookOf({ a: 1, hidden: "H" }, ["a", "hidden", "ref"], '{"a":1,"hidden":"H","ref":{"a":1,"deep":{"x":1,"hidden":"H"}}}')
			);
		});

		it("decides a nested node at the path of the node it stands for, for a reader it is handed to", async () => {
			await build([deny("modb.**", "owner.plain.hidden")]);
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.ref = api.owner.plain;
				return api.moda.make("hosted");
			});
			// Handed on, the nested node's members are decided where the node is named, for the reader it reaches too.
			expect(await api.modb.look(made)).toEqual(
				lookOf({ a: 1, hidden: "H" }, ["a", "hidden", "ref"], '{"a":1,"hidden":"H","ref":{"a":1,"deep":{"x":1,"hidden":"H"}}}')
			);
		});

		it("keeps a member a path through a nested node names, named where the node is not", async () => {
			await build([deny("modb.**", "owner.hosted.ref.hidden")]);
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.ref = api.owner.plain;
				return api.moda.make("hosted");
			});
			// The deny names the member under the route through the holder, not where the node is: the nested node's
			// members are decided at its own path, so the member is shown, and the holder's own member is shown too.
			expect(await api.modb.look(made)).toEqual(
				lookOf({ a: 1, hidden: "H" }, ["a", "hidden", "ref"], '{"a":1,"hidden":"H","ref":{"a":1,"hidden":"H","deep":{"x":1,"hidden":"H"}}}')
			);
		});

		it("answers a Proxy stored in a run as data to the walk and code to the view", async () => {
			await build([deny("modb.**", "owner.stored.px.secret")]);
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.px = api.owner.stored.px;
				return api.moda.make("hosted");
			});
			// The maker is handed the Proxy; the view over it decides each key by path, so the member the rules
			// refuse is absent and the one allowed is shown.
			expect(await api.modb.look(made)).toEqual(
				lookOf({ a: 1, hidden: "H" }, ["a", "hidden", "px"], '{"a":1,"hidden":"H","px":{"pub":1,"hidden":"H"}}')
			);
			// The host reads what moda made, and neither the maker nor the host is denied, so the Proxy answers for
			// itself: the refused key of the tree is not the raw Proxy's own answer.
			expect(made.px).toBeDefined();
			expect(made.px.secret).toBe("S");
			expect("secret" in made.px).toBe(true);
			expect(JSON.stringify(made.px)).toBe('{"pub":1,"secret":"S","hidden":"H"}');
		});

		it("shows a member that is the node fronting the module's own Proxy an exact deny on its own path leaves alone", async () => {
			await build([deny("modb.**", "owner.pxnode.p")]);
			const made = await api.slothlet.context.run.self({ tag: "w" }, (view) => {
				view.owner.hosted.nodeP = api.owner.pxnode.p;
				return api.moda.make("hosted");
			});
			// The node-fronting form answers as the raw Proxy's does (#1994): the member is shown, and what the node
			// answers is decided fresh once the reader is handed it — the node rule for ordinary nodes does not apply
			// to a node whose impl is the module's own Proxy.
			expect(await api.modb.look(made)).toEqual(
				lookOf({ a: 1, hidden: "H" }, ["a", "hidden", "nodeP"], '{"a":1,"hidden":"H","nodeP":{"secret":"SECRET","b":2}}')
			);
		});

		it("covers the leaf alone a :write deny at a proxy-fronting node's own path names: writes beneath it land", async () => {
			await build([deny("owner.**", "owner.pxnode.p:write")]);
			// A member of what the leaf fronts, a new member on the node that holds the leaf, and a member of a
			// function node beside it: the deny at the leaf's own path covers the leaf alone — writes beneath it
			// land, as a function's members' writes do.
			expect(await api.owner.writeBeneath()).toEqual({ leaf: 3, holder: 1, fn: "t" });
			// The leaf itself the deny still takes: replacing it is refused.
			expect(await api.owner.replaceLeaf()).toEqual({ threw: "PERMISSION_DENIED" });
		});

		it("refuses the writes beneath a deny at the holder's own path the same leaf sits under", async () => {
			await build([deny("owner.**", "owner.pxnode:write")]);
			// The holder is a plain object the tree holds as data, so its own :write deny reaches what it holds —
			// only a proxy-fronting leaf keeps its members' writes to its own path's rules.
			expect(await api.owner.writeBeneath()).toEqual({
				leaf: { threw: "PERMISSION_DENIED" },
				holder: { threw: "PERMISSION_DENIED" },
				fn: "t"
			});
		});

		it("leaves a function's members' writes alone a :write deny at the function's own path names", async () => {
			await build([deny("owner.**", "owner.writeBack:write")]);
			// A function's members' writes follow the function's own path's rules, as a Proxy's do: a member created
			// on the function lands, and the deny at the function's own path covers the function alone.
			expect(await api.owner.writeBeneath()).toEqual({ leaf: 3, holder: 1, fn: "t" });
		});

		it("hands an array member out as the node it is, and the node keeps the refusals, held under a second key too", async () => {
			await build([deny("modb.**", "owner.**.1"), deny("modb.**", "owner.**.0.secret")]);
			// The array member is the node for it, not a view over the raw array: the node's own serialization
			// decides each element, so the refused index answers null and the refused member inside element 0 is
			// absent.
			expect(await api.modb.json("owner.list")).toBe('[{"pub":1},null,{"pub":3,"secret":"U"}]');
			// The same array held by a second key of a holder of its own: the node met there keeps the refusals
			// its own path's rules name — the same result the first key answers.
			expect(await api.modb.json("owner.twice")).toBe(
				'{"one":[{"pub":1},null,{"pub":3,"secret":"U"}],"two":[{"pub":1},null,{"pub":3,"secret":"U"}]}'
			);
		});

		it("holds a deny the run adds for the run's own serializations, and only for them", async () => {
			await build();
			const made = await api.slothlet.context.run.self({ tag: "w" }, async (view) => {
				view.owner.hosted.first = api.owner.list;
				const made2 = api.moda.make("hosted");
				api.slothlet.permissions.rules.add({ caller: "modb.**", target: "owner.list.1", effect: "deny" });
				// The run's own serialization holds the deny at once.
				expect(await api.modb.json("owner.list")).toBe('[{"pub":1,"secret":"S"},null,{"pub":3,"secret":"U"}]');
				return made2;
			});
			// Closed, the rule the run added is gone: the array answers whole again, and the view the run made
			// before the add answers as it started.
			expect(await api.modb.json("owner.list")).toBe('[{"pub":1,"secret":"S"},{"pub":2,"secret":"T"},{"pub":3,"secret":"U"}]');
			expect(await api.modb.look(made)).toEqual(
				lookOf(
					{ a: 1, hidden: "H" },
					["a", "hidden", "first"],
					'{"a":1,"hidden":"H","first":[{"pub":1,"secret":"S"},{"pub":2,"secret":"T"},{"pub":3,"secret":"U"}]}'
				)
			);
		});

		it("holds an allow for some indexes under a deny policy, and leaves the rest null", async () => {
			api = await slothlet({
				base: join(FIXTURE, "host"),
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "deny",
					caller: { attribution },
					rules: [
						{ caller: "modb.**", target: "owner.list", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.length", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.toJSON", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.0", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.0.**", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.2", effect: "allow" },
						{ caller: "modb.**", target: "owner.list.2.**", effect: "allow" }
					]
				}
			});
			for (const name of ["owner", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
			for (const name of ["owner", "moda", "modb"]) await api[name];
			for (const name of ["hosted", "list"]) await api.owner[name];
			// The deny policy refuses what no allow names: index 1 answers null, the allowed indexes answer whole.
			expect(await api.modb.json("owner.list")).toBe('[{"pub":1,"secret":"S"},null,{"pub":3,"secret":"U"}]');
		});
	}
);

describe.each(matrix)(
	"the members of a module's own Proxy decide each by its own path > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		const deny = (caller, target) => ({ caller, target, effect: "deny" });

		const build = async (rules) => {
			api = await slothlet({
				base: join(FIXTURE, "host"),
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", caller: { attribution }, rules }
			});
			for (const name of ["owner", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
			for (const name of ["owner", "moda", "modb"]) await api[name];
			for (const name of ["pxnode", "pxgetter", "pxwrap", "pxarr"]) await api.owner[name];
			return api;
		};

		it("shows a method member an exact deny on the Proxy's own path leaves alone", async () => {
			await build([deny("modb.**", "owner.pxnode.p")]);
			// The holder's serialization hands the Proxy's shape as the Proxy it stands for: the method's
			// answer and the data member are decided each at the member's own path, and both are shown.
			// The host, denied nothing, sees the same members.
			expect(await api.modb.json("owner.pxnode")).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
			expect(JSON.stringify(api.owner.pxnode)).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
		});

		it("shows a getter behind the Proxy's trap an exact deny on the Proxy's own path leaves alone", async () => {
			await build([deny("modb.**", "owner.pxgetter.p")]);
			// The getter the target holds is passed through by the trap: its answer is the walk's read of
			// the member, shown to the reader by the member's own path like the data beside it.
			expect(await api.modb.json("owner.pxgetter")).toBe('{"p":{"g":"G","b":2}}');
			expect(JSON.stringify(api.owner.pxgetter)).toBe('{"p":{"g":"G","b":2}}');
		});

		it("refuses a getter an exact deny on its own path names, and leaves the others", async () => {
			await build([deny("modb.**", "owner.pxgetter.p.g")]);
			// The deny names the getter's own path: it is absent, the data beside it is shown — the
			// getter is decided at its own path, never by the holder's call.
			expect(await api.modb.json("owner.pxgetter")).toBe('{"p":{"b":2}}');
			expect(JSON.stringify(api.owner.pxgetter)).toBe('{"p":{"g":"G","b":2}}');
		});

		it("leaves a denied member out and lists the others, each decided at its own path", async () => {
			await build([deny("modb.**", "owner.pxnode.p.secret")]);
			// The deny names the member's own path: that member is absent, the one beside it is shown —
			// the Proxy's own path is untouched, and the host sees both members.
			expect(await api.modb.json("owner.pxnode")).toBe('{"a":1,"p":{"b":2}}');
			expect(JSON.stringify(api.owner.pxnode)).toBe('{"a":1,"p":{"secret":"SECRET","b":2}}');
		});

		it("decides the members of a Proxy nested in a plain object each at its own path", async () => {
			await build([deny("modb.**", "owner.pxwrap.inner")]);
			// The Proxy is a member of a plain object: the walk's shape for it stands where it stands, and
			// an exact deny on its own path covers the path alone — the members are shown, to the host too.
			expect(await api.modb.json("owner.pxwrap")).toBe('{"inner":{"secret":"SECRET","b":2}}');
			expect(JSON.stringify(api.owner.pxwrap)).toBe('{"inner":{"secret":"SECRET","b":2}}');
		});

		it("decides the members of a Proxy nested in an array each at its own path", async () => {
			await build([deny("modb.**", "owner.pxarr.0")]);
			// The element is handed as the node it is (as an array's members are), so the deny on the
			// element's own path covers the path alone and its members are shown, to the host as well.
			expect(await api.modb.json("owner.pxarr")).toBe('[{"secret":"SECRET","b":2}]');
			expect(JSON.stringify(api.owner.pxarr)).toBe('[{"secret":"SECRET","b":2}]');
		});
	}
);
