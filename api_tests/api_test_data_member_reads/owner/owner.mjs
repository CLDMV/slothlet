/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/owner/owner.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T10:42:42-08:00 (1796236962)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose frozen data object and regular expressions another module reads through `self`,
 * and the writer's own changes to them.
 * @module api_tests/api_test_data_member_reads/owner/owner
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { types } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/** A frozen data object holding built-in data members. */
export const cfg = Object.freeze({
	map: new Map([["a", 1]]),
	when: new Date(0),
	bytes: new Uint8Array(4),
	err: new Error("m")
});

/** The same members, unfrozen, for the comparison a reader without the write is held to. */
export const open = {
	map: new Map([["a", 1]]),
	when: new Date(0),
	bytes: new Uint8Array(4)
};

/** A global regular expression. */
export const re = /x/g;

/** A sticky regular expression. */
export const reY = /x/y;

/** A regular expression with neither flag. */
export const plain = /x/;

/** The map a getter on a frozen holder returns, and the getters' holders. */
export const getterMap = new Map([["a", 1]]);
/** A frozen holder whose map member is a getter. */
export const withGetter = Object.freeze({
	get map() {
		return getterMap;
	}
});
/** The same holder, unfrozen. */
export const openGetter = {
	get map() {
		return getterMap;
	}
};

/** A frozen holder whose prototype is a map the module owns. */
export const protoMap = Object.freeze(Object.create(new Map([["a", 1]])));

/** The plain object a getter on the unfrozen holder returns, for the run-isolation checks. */
export const getterPlain = { v: 1 };

/** An unfrozen holder whose `obj` member is a getter returning the plain object above. */
export const plainGetter = {
	get obj() {
		return getterPlain;
	}
};

/**
 * What the owner holds now, as the owner sees it.
 * @returns {Record<string, *>} The owner's state.
 */
export const state = () => ({
	mapKeys: [...cfg.map.keys()].join(","),
	mapA: cfg.map.get("a"),
	whenTime: cfg.when.getTime(),
	bytes0: cfg.bytes[0],
	lastIndex: re.lastIndex,
	lastIndexY: reY.lastIndex,
	lastIndexPlain: plain.lastIndex,
	openKeys: [...open.map.keys()].join(",")
});

/**
 * Run a change and report its outcome.
 * @param {Function} change - The change.
 * @returns {{value?: unknown, error?: string}} What it gave, or the code it was refused with.
 */
const attempt = (change) => {
	try {
		return { value: change() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Change the owner's own data and regular expression through `self`, as the owner may.
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome of each.
 */
export const writeOwn = () => {
	const own = self.owner;
	return {
		mapSet: attempt(() => own.cfg.map.set("writer", 1)),
		dateSet: attempt(() => own.cfg.when.setTime(7)),
		bytesIndex: attempt(() => {
			own.cfg.bytes[0] = 9;
		}),
		openMapSet: attempt(() => own.open.map.set("writer", 1)),
		lastIndexWrite: attempt(() => {
			own.re.lastIndex = 2;
		}),
		exec: attempt(() => own.re.exec("axb"))
	};
};

/**
 * A holder for the members of another realm the module holds: the host seeds it with `seedRealm`, handing the realm
 * its `Map`, `RegExp` and `Object` come from, so no module turns a string into code to build one.
 */
export const realm = {};

/**
 * Put the members of another realm into `realm`, made in the realm the host hands over: a `Map` and a global regular
 * expression, so a member of another realm's prototype is reachable from every module as a member of the holder is.
 * @param {{Map: Function, RegExp: Function, Object: Function}} vmRealm - The realm the members are made in.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
export const seedRealm = (vmRealm) =>
	attempt(() => {
		if (realm.map === undefined) {
			realm.map = new vmRealm.Map([["a", 1]]);
			realm.re = vmRealm.RegExp("x", "g");
		}
		return "ok";
	});

/** An owner export whose prototype is a plain object the module owns. */
export const openPlainProto = Object.create({ n: 5 });

/** An owner export that is frozen, whose prototype is a frozen plain object holding an open object. */
export const frozenFrozenProto = Object.freeze(Object.create(Object.freeze({ inner: { n: 6 } })));

/** Runs a function the caller hands over, as the module itself. */
export const invoke = (fn) => fn();

/**
 * What the owner holds of the members the other-realm and prototype checks read, as the owner sees it.
 * @returns {Record<string, *>} The owner's state.
 */
export const deepState = () => ({
	...state(),
	errMsg: cfg.err.message,
	vmKeys: realm.map === undefined ? "" : [...realm.map.keys()].join(","),
	vmLastIndex: realm.map === undefined ? 0 : realm.re.lastIndex,
	plainProtoN: openPlainProto.n,
	protoMapKeys: [...Object.getPrototypeOf(protoMap).keys()].join(","),
	getterPlainV: getterPlain.v
});

/**
 * The language-member probes run as the owner (see `language-probes`): the owner may write its own members, so what
 * the hooks are handed is the owner's object and what they write lands, as the owner's own change does.
 * @module api_tests/api_test_data_member_reads/owner/owner
 */

import { languageProbes } from "../language-probes.mjs";

/** @returns {{value?: unknown, error?: string}} The `Symbol.toStringTag` of `Map.prototype` replaced. */
export const b2MapTag = () => languageProbes.mapTag(self.owner);

/** @returns {{value?: unknown, error?: string}} `Object.prototype.toString` replaced. */
export const b2ObjToString = () => languageProbes.objToString(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.valueOf` replaced. */
export const b2DateValueOf = () => languageProbes.dateValueOf(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toString` replaced. */
export const b2DateToString = () => languageProbes.dateToString(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toISOString` replaced. */
export const b2DateToISO = () => languageProbes.dateToISO(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.exec` replaced. */
export const b2ReExec = () => languageProbes.reExec(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.global` replaced. */
export const b2ReGlobal = () => languageProbes.reGlobal(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.flags` replaced. */
export const b2ReFlags = () => languageProbes.reFlags(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.source` replaced. */
export const b2ReSource = () => languageProbes.reSource(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.constructor` — the species — replaced. */
export const b2ReSpecies = () => languageProbes.reSpecies(self.owner);

/** @returns {{value?: unknown, error?: string}} `Error.prototype.name` replaced. */
export const b2ErrName = () => languageProbes.errName(self.owner);

/** @returns {{value?: unknown, error?: string}} `Error.prototype.toString` replaced. */
export const b2ErrToString = () => languageProbes.errToString(self.owner);

/** @returns {{value?: unknown, error?: string}} A method the owner added to `Map.prototype`, called with the view and with another `this` (N6). */
export const addedMethodOtherThis = () => languageProbes.addedMethodOtherThis(self.owner);

/** @returns {{value?: unknown, error?: string}} A member of another realm's `Map.prototype` the owner replaced. */
export const vmGetReplace = (vmRealm) => languageProbes.vmGetReplace(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} A getter the owner put on another realm's `Map.prototype`. */
export const vmAddedGetter = (vmRealm) => languageProbes.vmAddedGetter(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} A method the owner put on another realm's `Map.prototype`. */
export const vmAddedMethod = (vmRealm) => languageProbes.vmAddedMethod(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} Another realm's `Object.prototype.toString` replaced. */
export const vmObjToString = (vmRealm) => languageProbes.vmObjToString(self.owner, vmRealm);

/** Runs a function the caller hands over, as the module itself (I8). */
export const setOn = (value) => value.set("d2", 1);

/** @returns {{value?: unknown, error?: string}} The platform's `TextDecoder` taking the frozen member's bytes (I9). */
export const nativeDecode = () => attempt(() => new TextDecoder().decode(self.owner.cfg.bytes));

/** @returns {{value?: unknown, error?: string}} The platform's hash taking the frozen member's bytes (I9). */
export const nativeHash = () => attempt(() => createHash("sha1").update(self.owner.cfg.bytes).digest("hex").slice(0, 6));

/** @returns {{value?: unknown, error?: string}} `fs.writeFileSync` taking the frozen member's bytes (I9). */
export const nativeFsWrite = () => attempt(() => (writeFileSync(devNull, self.owner.cfg.bytes), "ok"));

/** @returns {{value?: unknown, error?: string}} `util.types` classifying the frozen member's bytes and map (I9). */
export const nativeTypes = () => attempt(() => `${types.isUint8Array(self.owner.cfg.bytes)}/${types.isMap(self.owner.cfg.map)}`);

/**
 * Define a member on the unfrozen holder whose value is the holder's map, and write through it: inside a run of its
 * own under full isolation, the member holds the run's copy and nothing of it reaches the instance (B3).
 * @returns {Record<string, {value?: unknown, error?: string}>} Whether the member is the map, and what the map holds.
 */
export const defineCopyOpen = () => ({
	define: attempt(() => {
		Object.defineProperty(self.owner.open, "m2", {
			value: self.owner.open.map,
			writable: true,
			enumerable: true,
			configurable: true
		});
		return "ok";
	}),
	same: attempt(() => self.owner.open.m2 === self.owner.open.map),
	set: attempt(() => (self.owner.open.m2.set("m2", 1), "ok")),
	keys: attempt(() => [...self.owner.open.map.keys()].join(","))
});

/**
 * Define a member the frozen holder holds fixed again, with the value it holds: inside a run of its own under full
 * isolation the definition goes through as one, as it does outside a run (review 14 item 13).
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome of the definition and the read of it.
 */
export const defineSameFrozen = () => ({
	define: attempt(
		() =>
			Object.defineProperty(self.owner.cfg, "map", {
				value: self.owner.cfg.map,
				writable: false,
				enumerable: true,
				configurable: false
			}) && "ok"
	),
	read: attempt(() => [...self.owner.cfg.map.keys()].join(","))
});
