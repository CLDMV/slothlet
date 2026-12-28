/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-serialize-cycle.test.vitest.mjs
 *	@Date: 2026-12-21T16:01:11-08:00 (1797897671)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:32:34-08:00 (1797957154)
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
// one — next's own answering, with nothing the reader may not read shown in either — so its keys are held to the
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

	const build = async (rules = SPLIT.rules) => {
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution }, rules }
		});
		for (const name of ["owner", "moda", "modb"]) await api.slothlet.api.add(name, join(FIXTURE, name), { id: name });
		for (const name of ["owner", "moda", "modb"]) await api[name];
		for (const name of ["split", "snap"]) await api.owner[name];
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
						{ caller: "rb.**", target: "data.**.hidden", effect: "deny" }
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
	}
);
