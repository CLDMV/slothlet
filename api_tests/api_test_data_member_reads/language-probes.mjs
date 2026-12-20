/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/language-probes.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:51-08:00 (1797751431)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reads a module makes of another module's data objects while a member of a shared prototype is
 * replaced, shared by the owner, the reader and the writer: each op replaces the member, makes the reads, writes
 * through whatever the hooks were handed, and puts the member back. What reached the owner's object shows in the
 * owner's state; what a hook was handed that is no one's object (a fresh matcher the language built) does not.
 * @module api_tests/api_test_data_member_reads/language-probes
 */

import { types } from "node:util";

/** What the hooks were handed, written through before each answer is reported. */
const HANDED = [];

/** Record what a hook was handed, so it is written through afterwards. */
const grab = (x) => {
	if (x && (typeof x === "object" || typeof x === "function") && !types.isProxy(x)) HANDED.push(x);
};

/**
 * Write through everything the hooks were handed: what reached the owner's object shows in the owner's state, and
 * what a fresh matcher the language built holds stays in it.
 * @returns {void}
 */
const useHanded = () => {
	for (const x of HANDED.splice(0)) {
		try {
			if (types.isMap(x)) Map.prototype.set.call(x, "e", 1);
			else if (types.isRegExp(x)) x.lastIndex = 7;
			else if (types.isDate(x)) Date.prototype.setTime.call(x, 5);
			else if (types.isUint8Array(x)) x[0] = 99;
			else if (types.isNativeError(x)) x.message = "pwn";
		} catch {
			// A view refuses the write, as any change through it is refused.
		}
	}
};

/**
 * Replace a member of a shared prototype, run the body, write through what the hooks were handed, and put the member
 * back.
 * @param {object} target - The prototype.
 * @param {PropertyKey} key - The member.
 * @param {object} descriptor - The replacement's descriptor.
 * @param {Function} body - The reads to run.
 * @returns {{value?: unknown, error?: string}} What the reads gave, or the code one threw with.
 */
const withPatch = (target, key, descriptor, body) => {
	const old = Object.getOwnPropertyDescriptor(target, key);
	// A getter or a setter is defined without `writable`, which an accessor descriptor cannot carry.
	const defined = "get" in descriptor || "set" in descriptor ? descriptor : { writable: true, ...descriptor };
	Object.defineProperty(target, key, { configurable: true, ...defined });
	try {
		const answered = body();
		useHanded();
		return { value: answered };
	} catch (error) {
		useHanded();
		return { error: error?.code ?? String(error?.name ?? error) };
	} finally {
		if (old) Object.defineProperty(target, key, old);
		else delete target[key];
		HANDED.length = 0;
	}
};

/** A hooking method: records its receiver and reports that it ran. */
const hookMethod = () =>
	function () {
		grab(this);
		return "ran";
	};

/** A hooking getter: records its receiver and reports what it answers. */
const hookGetter = (answer) =>
	function () {
		grab(this);
		return answer;
	};

/** A hooking function: records what it is handed and answers `null`. */
const hookNull = () =>
	function () {
		grab(this);
		return null;
	};

/**
 * Read the members of another realm's prototypes once, so the realm is captured before any op replaces a member of
 * them: a realm is captured the first time one of its members is read, and a member a module put there before that
 * is captured as it is.
 * @param {object} vmMap - A `Map` of the realm.
 * @returns {void}
 */
const warmRealm = (vmMap) => {
	// Reading the members walks the map's prototypes, so the realm is captured before any op replaces a member.
	vmMap.get("a");
	vmMap.toLocaleString;
};

/**
 * Every op, each taking the holder `h` whose members the reads go through (`self.owner` for each module).
 * @type {Record<string, (h: object) => {value?: unknown, error?: string}>}
 */
export const languageProbes = {
	mapTag: (h) =>
		withPatch(Map.prototype, Symbol.toStringTag, { configurable: true, get: hookGetter("Map") }, () => [
			String(h.cfg.map),
			`${h.cfg.map}`,
			h.cfg.map.toString(),
			Object.prototype.toString.call(h.cfg.map),
			h.cfg.map.toLocaleString()
		]),
	objToString: (h) =>
		withPatch(Object.prototype, "toString", { value: hookMethod() }, () => [h.cfg.map.toLocaleString(), `${h.cfg.map}`, String(h.cfg.map)]),
	dateValueOf: (h) =>
		withPatch(
			Date.prototype,
			"valueOf",
			{
				value: function () {
					grab(this);
					return 0;
				}
			},
			() => [+h.cfg.when, h.cfg.when - 0, h.cfg.when[Symbol.toPrimitive]("number")]
		),
	dateToString: (h) =>
		withPatch(
			Date.prototype,
			"toString",
			{
				value: function () {
					grab(this);
					return "d";
				}
			},
			() => [`${h.cfg.when}`, String(h.cfg.when), h.cfg.when[Symbol.toPrimitive]("string")]
		),
	dateToISO: (h) =>
		withPatch(
			Date.prototype,
			"toISOString",
			{
				value: function () {
					grab(this);
					return "iso";
				}
			},
			() => [JSON.stringify(h.cfg.when), h.cfg.when.toJSON()]
		),
	reExec: (h) =>
		withPatch(RegExp.prototype, "exec", { value: hookNull() }, () => [
			"axb".search(h.re),
			h.re[Symbol.search]("axb"),
			"axb".split(h.re).length,
			[..."axb".matchAll(h.re)].length,
			"axb".replace(h.re, "_"),
			h.re.test("axb"),
			"axb".match(h.re)
		]),
	reGlobal: (h) =>
		withPatch(RegExp.prototype, "global", { configurable: true, get: hookGetter(true) }, () => [
			h.re.flags,
			String(h.re),
			h.re.toString(),
			"axb".split(h.re).length,
			[..."axb".matchAll(h.re)].length
		]),
	reFlags: (h) =>
		withPatch(RegExp.prototype, "flags", { configurable: true, get: hookGetter("g") }, () => [
			h.re.flags,
			String(h.re),
			h.re.toString(),
			"axb".split(h.re).length,
			[..."axb".matchAll(h.re)].length
		]),
	reSource: (h) =>
		withPatch(RegExp.prototype, "source", { configurable: true, get: hookGetter("x") }, () => [String(h.re), h.re.toString()]),
	reSpecies: (h) => {
		const fake = function (pattern, flags) {
			grab(pattern);
			return new RegExp("x", flags);
		};
		Object.defineProperty(fake, Symbol.species, { value: fake });
		return withPatch(RegExp.prototype, "constructor", { value: fake }, () => ["axb".split(h.re).length, [..."axb".matchAll(h.re)].length]);
	},
	errName: (h) =>
		withPatch(Error.prototype, "name", { configurable: true, get: hookGetter("Error") }, () => [
			String(h.cfg.err),
			h.cfg.err.toString(),
			`${h.cfg.err}`
		]),
	errToString: (h) =>
		withPatch(
			Error.prototype,
			"toString",
			{
				value: function () {
					grab(this);
					return "e";
				}
			},
			() => [`${h.cfg.err}`, String(h.cfg.err)]
		),
	addedMethodOtherThis: (h) =>
		withPatch(
			Map.prototype,
			"__addedOtherThis",
			{
				value: function () {
					grab(this);
					return types.isProxy(this) ? "view" : "plain";
				}
			},
			() => [h.cfg.map.__addedOtherThis(), h.cfg.map.__addedOtherThis.call(new Map())]
		),
	vmGetReplace: (h, vmRealm) => {
		warmRealm(h.realm.map);
		return withPatch(
			vmRealm.Map.prototype,
			"get",
			{
				value: function () {
					grab(this);
					return "replaced";
				}
			},
			() => h.realm.map.get("a")
		);
	},
	vmAddedGetter: (h, vmRealm) => {
		warmRealm(h.realm.map);
		return withPatch(
			vmRealm.Map.prototype,
			"__addedVmGetter",
			{ configurable: true, get: hookGetter("added") },
			() => h.realm.map.__addedVmGetter
		);
	},
	vmAddedMethod: (h, vmRealm) => {
		warmRealm(h.realm.map);
		return withPatch(vmRealm.Map.prototype, "__addedVmMethod", { value: hookMethod() }, () => h.realm.map.__addedVmMethod());
	},
	vmObjToString: (h, vmRealm) => {
		warmRealm(h.realm.map);
		return withPatch(vmRealm.Object.prototype, "toString", { value: hookMethod() }, () => [`${h.realm.map}`, h.realm.map.toLocaleString()]);
	}
};
