/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-serialize-cycle.test.vitest.mjs
 *	@Date: 2026-12-21T16:01:11-08:00 (1797897671)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:09:50-08:00 (1798074590)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Serializing data that holds itself, directly or through another object or an array, never shows a
 * member the reader may not read: the walk answers a repeat on its path with the copy it is making of the object, so
 * the cycle closes on the copy, and the member is gone wherever the value appears. A copy stays only where a real
 * change lies beneath it, so a cyclic object nothing is denied in is handed back as the module's own — beside a
 * denied member, held at two keys, and as a node a reader kept earlier serializing as plain JavaScript does.
 *
 * @description
 * The fixture's `owner` file exports a plain object whose own `toJSON` gives data holding itself, an exported class
 * instance that holds itself with no `toJSON` of its own, an own `toJSON` giving the same self-holding instance on
 * each call, an own `toJSON` giving data the array of its own holds, two objects cycling through each other, an
 * object its array holds, and a plain object held twice with no cycle at all, beside a `toJSON` and a plain export
 * holding an untouched self-holding sibling, and a `toJSON` holding one self-holding object at two keys. A reader
 * the rules name and a writer they do not serialize them through `self`, now and from a timer through a node they
 * kept, in eager and lazy mode, the async and live runtime, and under both attributions. The expected answers are
 * plain JavaScript's on the same values with the member left out.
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

const CYCLIC = ["owner.cfg", "owner.inst", "owner.cycled", "owner.ring", "owner.boxedValue"];
// `boxedValue`'s array member serializes through its node, which answers in two laps where plain JavaScript gives
// one — next's own answering, with nothing the reader may not read shown in either — so its keys are held to the
// plain-JS twin only through `JSON.stringify` and the cutting replacer.
const KEYED = ["owner.cfg", "owner.inst", "owner.cycled", "owner.ring"];
const PATHS = [...CYCLIC, "owner.holder"];

// `ring`'s two objects are each reached by two routes, so its deny names the member at every route to it; the twin
// then has the member gone wherever the value appears.
const DENIED = ["cfg.hidden", "inst.hidden", "cycled.hidden", "ring.**.hidden", "boxedValue.hidden", "holder.a.hidden"];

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
 * What a self-holding value answers when it is read as itself: the same object on each call, what a `#private`
 * getter on the class prototype reads, and what the second call sees of a write to the first.
 * @param {function(): object} get - What the value's `toJSON` gives, on each call.
 * @returns {{same: boolean, n: *, written: *}} The answers.
 */
function rawOf(get) {
	const first = get();
	const second = get();
	const n = answer(() => first.n);
	first.pub = 42;
	return { same: first === second, n, written: second.pub };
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
		for (const path of PATHS) await api.owner[path.slice("owner.".length)];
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

	it("closes the cycle on the copy the node's toJSON gives", async () => {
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

	it("hands a cyclic `toJSON` result the reader is denied nothing in back as the module's own", async () => {
		const owner = await twin("raw");
		await build(DENIED.map((path) => ({ caller: "reader.**", target: `owner.${path}`, effect: "deny" })));
		const want = rawOf(() => stripped(owner, "owner.cached"));
		expect(await api.reader.raw("owner.cached")).toEqual(want);
		expect(await api.writer.raw("owner.cached")).toEqual(want);
	});

	it("hands an untouched sibling of a denied member back as the module's own", async () => {
		await build([
			{ caller: "reader.**", target: "owner.sib.hidden", effect: "deny" },
			{ caller: "reader.**", target: "owner.sibPlain.hidden", effect: "deny" }
		]);
		// The `toJSON` path: the sibling the result holds is the module's own object — two calls hand the same one,
		// its `#private` getter reads, and a write to it is on it for the next call.
		expect(await api.reader.sib("owner.sib")).toEqual({ same: true, n: 1, written: 42 });
		// The plain-data path: the replacer is handed the sibling itself, and the write it makes is on the node for
		// the next read.
		const got = await api.reader.replacee("owner.sibPlain", "x");
		expect(got.text).toEqual({ threw: "TypeError" });
		expect(got.n).toBe(1);
		expect(got.pub).toBe(1);
		const again = await api.reader.replacee("owner.sibPlain", "x");
		expect(again.n).toBe(1);
		expect(again.pub).toBe(42);
	});

	it("keeps a shared object that holds itself the same object at every key nothing is denied beneath", async () => {
		await build([{ caller: "reader.**", target: "owner.twinHold.hidden", effect: "deny" }]);
		expect(await api.reader.shared("owner.twinHold")).toEqual({ same: true, hidden: false });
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
