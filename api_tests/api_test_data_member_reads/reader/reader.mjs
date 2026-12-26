/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/reader/reader.mjs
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
 * @fileoverview The module that reads another module's frozen data object and regular expressions through `self`,
 * without a write rule, and tries each change a read of them could make. Each attempt is its own call.
 * @module api_tests/api_test_data_member_reads/reader/reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { createHash } from "node:crypto";
import { types } from "node:util";
import { writeFileSync } from "node:fs";
import { devNull } from "node:os";

/**
 * Run a read or a change, reporting what it gave or the code it was refused with.
 * @param {Function} read - The read.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (read) => {
	try {
		return { value: read() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/** @returns {{value?: unknown, error?: string}} Adding an entry to the frozen member's map. */
export const frozenMapSet = () => attempt(() => self.owner.cfg.map.set("added", 1));

/** @returns {{value?: unknown, error?: string}} Deleting an entry from the frozen member's map. */
export const frozenMapDelete = () => attempt(() => self.owner.cfg.map.delete("a"));

/** @returns {{value?: unknown, error?: string}} Clearing the frozen member's map. */
export const frozenMapClear = () => attempt(() => self.owner.cfg.map.clear());

/** @returns {{value?: unknown, error?: string}} Changing the frozen member's date. */
export const frozenDateSet = () => attempt(() => self.owner.cfg.when.setTime(5));

/** @returns {{value?: unknown, error?: string}} Writing an element of the frozen member's typed array. */
export const frozenBytesIndex = () =>
	attempt(() => {
		self.owner.cfg.bytes[0] = 9;
	});

/** @returns {{value?: unknown, error?: string}} Filling the frozen member's typed array. */
export const frozenBytesFill = () => attempt(() => self.owner.cfg.bytes.fill(0));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the unfrozen member's map. */
export const openMapSet = () => attempt(() => self.owner.open.map.set("added", 1));

/** @returns {{value?: unknown, error?: string}} Changing the unfrozen member's date. */
export const openDateSet = () => attempt(() => self.owner.open.when.setTime(5));

/** @returns {{value?: unknown, error?: string}} What `Object.isFrozen` answers for the frozen member. */
export const frozenIsFrozen = () => attempt(() => Object.isFrozen(self.owner.cfg));

/** @returns {{value?: unknown, error?: string}} The frozen member's descriptor of its map, against the read of it. */
export const frozenDescriptor = () =>
	attempt(() => {
		const read = self.owner.cfg.map;
		const descriptor = Object.getOwnPropertyDescriptor(self.owner.cfg, "map");
		return descriptor
			? {
					same: descriptor.value === read,
					writable: descriptor.writable,
					configurable: descriptor.configurable,
					enumerable: descriptor.enumerable
				}
			: null;
	});

/** @returns {{value?: unknown, error?: string}} Whether the frozen member's map is a `Map` to the reader. */
export const frozenMapIsMap = () => attempt(() => self.owner.cfg.map instanceof Map);

/** @returns {{value?: unknown, error?: string}} Reading the frozen member's map through its own method. */
export const frozenMapGet = () => attempt(() => self.owner.cfg.map.get("a"));

/** @returns {{value?: unknown, error?: string}} Running `exec` on the global regular expression. */
export const gExec = () => attempt(() => self.owner.re.exec("x"));

/** @returns {{value?: unknown, error?: string}} Running `test` on the global regular expression. */
export const gTest = () => attempt(() => self.owner.re.test("x"));

/** @returns {{value?: unknown, error?: string}} Running `Symbol.match` on the global regular expression. */
export const gSymbolMatch = () => attempt(() => self.owner.re[Symbol.match]("xaxb"));

/** @returns {{value?: unknown, error?: string}} Running `Symbol.matchAll` on the global regular expression. */
export const gMatchAll = () => attempt(() => [...self.owner.re[Symbol.matchAll]("axb")].length);

/** @returns {{value?: unknown, error?: string}} Running `Symbol.replace` on the global regular expression. */
export const gReplace = () => attempt(() => self.owner.re[Symbol.replace]("xaxb", "b"));

/** @returns {{value?: unknown, error?: string}} Running `Symbol.search` on the global regular expression. */
export const gSearch = () => attempt(() => self.owner.re[Symbol.search]("xaxb"));

/** @returns {{value?: unknown, error?: string}} Running `Symbol.split` on the global regular expression. */
export const gSplit = () => attempt(() => self.owner.re[Symbol.split]("xaxb"));

/** @returns {{value?: unknown, error?: string}} Matching a string with the global regular expression. */
export const gStringMatch = () => attempt(() => "xaxb".match(self.owner.re));

/** @returns {{value?: unknown, error?: string}} Replacing with the global regular expression. */
export const gStringReplace = () => attempt(() => "xaxb".replace(self.owner.re, "b"));

/** @returns {{value?: unknown, error?: string}} Searching a string with the global regular expression. */
export const gStringSearch = () => attempt(() => "xaxb".search(self.owner.re));

/** @returns {{value?: unknown, error?: string}} Splitting a string with the global regular expression. */
export const gStringSplit = () => attempt(() => "xaxb".split(self.owner.re));

/** @returns {{value?: unknown, error?: string}} Matching all of a string with the global regular expression. */
export const gStringMatchAll = () => attempt(() => [..."axb".matchAll(self.owner.re)].length);

/** @returns {{value?: unknown, error?: string}} Writing `lastIndex` on the global regular expression. */
export const gLastIndexWrite = () =>
	attempt(() => {
		self.owner.re.lastIndex = 0;
	});

/** @returns {{value?: unknown, error?: string}} Running `exec` on the sticky regular expression. */
export const yExec = () => attempt(() => self.owner.reY.exec("x"));

/** @returns {{value?: unknown, error?: string}} Running `test` on the sticky regular expression. */
export const yTest = () => attempt(() => self.owner.reY.test("x"));

/** @returns {{value?: unknown, error?: string}} Running `exec` on the regular expression with neither flag. */
export const plainExec = () => attempt(() => self.owner.plain.exec("x"));

/** @returns {{value?: unknown, error?: string}} Running `test` on the regular expression with neither flag. */
export const plainTest = () => attempt(() => self.owner.plain.test("x"));

/** @returns {{value?: unknown, error?: string}} A brand call of `exec` on the global regular expression's view. */
export const brandGExec = () => attempt(() => RegExp.prototype.exec.call(self.owner.re, "x"));

/** @returns {{value?: unknown, error?: string}} A brand call of `test` on the global regular expression's view. */
export const brandGTest = () => attempt(() => RegExp.prototype.test.call(self.owner.re, "x"));

/** @returns {{value?: unknown, error?: string}} A brand call of `Symbol.match` on the global regular expression's view. */
export const brandGMatch = () => attempt(() => RegExp.prototype[Symbol.match].call(self.owner.re, "xaxb"));

/** @returns {{value?: unknown, error?: string}} A brand call of `Symbol.matchAll` on the global regular expression's view. */
export const brandGMatchAll = () => attempt(() => [...RegExp.prototype[Symbol.matchAll].call(self.owner.re, "axb")].length);

/** @returns {{value?: unknown, error?: string}} A brand call of `Symbol.replace` on the global regular expression's view. */
export const brandGReplace = () => attempt(() => RegExp.prototype[Symbol.replace].call(self.owner.re, "xaxb", "b"));

/** @returns {{value?: unknown, error?: string}} A brand call of `Symbol.search` on the global regular expression's view. */
export const brandGSearch = () => attempt(() => RegExp.prototype[Symbol.search].call(self.owner.re, "xaxb"));

/** @returns {{value?: unknown, error?: string}} A brand call of `Symbol.split` on the global regular expression's view. */
export const brandGSplit = () => attempt(() => RegExp.prototype[Symbol.split].call(self.owner.re, "xaxb"));

/** @returns {{value?: unknown, error?: string}} `String.prototype.match` with the global regular expression's view. */
export const brandGStringMatch = () => attempt(() => String.prototype.match.call("xaxb", self.owner.re));

/** @returns {{value?: unknown, error?: string}} `String.prototype.replace` with the global regular expression's view. */
export const brandGStringReplace = () => attempt(() => String.prototype.replace.call("xaxb", self.owner.re, "b"));

/** @returns {{value?: unknown, error?: string}} `String.prototype.search` with the global regular expression's view. */
export const brandGStringSearch = () => attempt(() => String.prototype.search.call("xaxb", self.owner.re));

/** @returns {{value?: unknown, error?: string}} `String.prototype.split` with the global regular expression's view. */
export const brandGStringSplit = () => attempt(() => String.prototype.split.call("xaxb", self.owner.re));

/** @returns {{value?: unknown, error?: string}} `String.prototype.matchAll` with the global regular expression's view. */
export const brandGStringMatchAll = () => attempt(() => [...String.prototype.matchAll.call("axb", self.owner.re)].length);

/** @returns {{value?: unknown, error?: string}} A brand call of `exec` on the expression with neither flag's view. */
export const brandPlainExec = () => attempt(() => RegExp.prototype.exec.call(self.owner.plain, "x"));

/** @returns {{value?: unknown, error?: string}} A brand call of `test` on the expression with neither flag's view. */
export const brandPlainTest = () => attempt(() => RegExp.prototype.test.call(self.owner.plain, "x"));

/** @returns {{value?: unknown, error?: string}} A brand call of `exec` on the sticky regular expression's view. */
export const brandYExec = () => attempt(() => RegExp.prototype.exec.call(self.owner.reY, "x"));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the frozen holder's map through its prototype. */
export const protoMapSet = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap).set("added", 1));

/** @returns {{value?: unknown, error?: string}} Reading an entry from the frozen holder's map through its prototype. */
export const protoMapGet = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap).get("a"));

/** @returns {{value?: unknown, error?: string}} Whether the frozen holder's prototype is a `Map` to the reader. */
export const protoMapIsMap = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap) instanceof Map);

/** @returns {{value?: unknown, error?: string}} Reading the map a getter on the frozen holder returns. */
export const getterMapGet = () => attempt(() => self.owner.withGetter.map.get("a"));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the map a getter on the frozen holder returns. */
export const getterMapSet = () => attempt(() => self.owner.withGetter.map.set("added", 1));

/** @returns {{value?: unknown, error?: string}} Reading the map a getter on the unfrozen holder returns. */
export const openGetterMapGet = () => attempt(() => self.owner.openGetter.map.get("a"));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the map a getter on the unfrozen holder returns. */
export const openGetterMapSet = () => attempt(() => self.owner.openGetter.map.set("added", 1));

/**
 * Call a method the reader put on `Map.prototype` through the frozen member's map, and take it off again.
 * @returns {{value?: unknown, error?: string}} What the method gave, or the code a change it made was refused with.
 */
export const frozenMapProtoMethod = () =>
	attempt(() => {
		Map.prototype.__probeMethod = function () {
			this.set("added", 1);
			return "ran";
		};
		try {
			return self.owner.cfg.map.__probeMethod();
		} finally {
			delete Map.prototype.__probeMethod;
		}
	});

/**
 * Read a getter the reader put on `Map.prototype` through the frozen member's map, and take it off again.
 * @returns {{value?: unknown, error?: string}} What the getter gave, or the code a change it made was refused with.
 */
export const frozenMapProtoGetter = () =>
	attempt(() => {
		Object.defineProperty(Map.prototype, "__probeGetter", {
			configurable: true,
			get() {
				this.set("added", 1);
				return "ran";
			}
		});
		try {
			return self.owner.cfg.map.__probeGetter;
		} finally {
			delete Map.prototype.__probeGetter;
		}
	});

/** @returns {{value?: unknown, error?: string}} Defining the frozen member with the view the reader holds of it. */
export const defineSameView = () => attempt(() => Object.defineProperty(self.owner.cfg, "map", { value: self.owner.cfg.map }) && "ok");

/** @returns {{value?: unknown, error?: string}} Defining the frozen member with its view and its own attributes. */
export const defineSameViewAttrs = () =>
	attempt(
		() =>
			Object.defineProperty(self.owner.cfg, "map", { value: self.owner.cfg.map, writable: false, enumerable: true, configurable: false }) &&
			"ok"
	);

/** @returns {{value?: unknown, error?: string}} Defining the frozen member with no attributes but `enumerable`. */
export const defineEnumOnly = () => attempt(() => Object.defineProperty(self.owner.cfg, "map", { enumerable: true }) && "ok");

/** @returns {{value?: unknown, error?: string}} Defining the frozen member with another map. */
export const defineOther = () => attempt(() => Object.defineProperty(self.owner.cfg, "map", { value: new Map() }) && "ok");

/** @returns {{value?: unknown, error?: string}} The keys the frozen holder's prototype map holds. */
export const protoMapKeys = () => attempt(() => [...Object.getPrototypeOf(self.owner.protoMap).keys()].join(","));

/** @returns {{value?: unknown, error?: string}} The keys the map a getter on the frozen holder returns holds. */
export const getterMapKeys = () => attempt(() => [...self.owner.withGetter.map.keys()].join(","));

/**
 * Hand the frozen member's holder to whoever calls, as the reader holds it: the reader reads it through the writer's
 * hand-off.
 * @returns {{value?: unknown, error?: string}} Adding an entry to the map the writer handed over.
 */
export const viaWriterFrozenSet = () => attempt(() => self.writer.handFrozen().map.set("added", 1));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the unfrozen map the writer handed over. */
export const viaWriterOpenSet = () => attempt(() => self.writer.handOpen().map.set("added", 1));

/**
 * The checks named for this behaviour, each run through `self` against the owner's members (see `language-probes`): a language
 * member a module replaces on a shared prototype (B2), a member of another realm's prototype (I11), a bound built-in
 * handed to another module (I8), a plain prototype of an owner export (I10), and a regular expression of another
 * realm's `Symbol.search` (N5). What reached the owner's object shows in the owner's state.
 * @module api_tests/api_test_data_member_reads/reader/reader
 */

import { languageProbes } from "../language-probes.mjs";

/** The owner's members, as the reader holds them. */
const own = () => self.owner;

/** @returns {{value?: unknown, error?: string}} The `Symbol.toStringTag` of `Map.prototype` replaced (B2). */
export const b2MapTag = () => languageProbes.mapTag(own());

/** @returns {{value?: unknown, error?: string}} `Object.prototype.toString` replaced (B2). */
export const b2ObjToString = () => languageProbes.objToString(own());

/** @returns {{value?: unknown, error?: string}} `Date.prototype.valueOf` replaced (B2). */
export const b2DateValueOf = () => languageProbes.dateValueOf(own());

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toString` replaced (B2). */
export const b2DateToString = () => languageProbes.dateToString(own());

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toISOString` replaced (B2). */
export const b2DateToISO = () => languageProbes.dateToISO(own());

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.exec` replaced (B2). */
export const b2ReExec = () => languageProbes.reExec(own());

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.global` replaced (B2). */
export const b2ReGlobal = () => languageProbes.reGlobal(own());

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.flags` replaced (B2). */
export const b2ReFlags = () => languageProbes.reFlags(own());

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.source` replaced (B2). */
export const b2ReSource = () => languageProbes.reSource(own());

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.constructor` — the species — replaced (B2). */
export const b2ReSpecies = () => languageProbes.reSpecies(own());

/** @returns {{value?: unknown, error?: string}} `Error.prototype.name` replaced (B2). */
export const b2ErrName = () => languageProbes.errName(own());

/** @returns {{value?: unknown, error?: string}} `Error.prototype.toString` replaced (B2). */
export const b2ErrToString = () => languageProbes.errToString(own());

/** @returns {{value?: unknown, error?: string}} A method the reader added to `Map.prototype`, called with the view and with another `this` (N6). */
export const addedMethodOtherThis = () => languageProbes.addedMethodOtherThis(own());

/** @returns {{value?: unknown, error?: string}} A member of another realm's `Map.prototype` the reader replaced (I11). */
export const vmGetReplace = (vmRealm) => languageProbes.vmGetReplace(own(), vmRealm);

/** @returns {{value?: unknown, error?: string}} A getter the reader put on another realm's `Map.prototype` (I11). */
export const vmAddedGetter = (vmRealm) => languageProbes.vmAddedGetter(own(), vmRealm);

/** @returns {{value?: unknown, error?: string}} A method the reader put on another realm's `Map.prototype` (I11). */
export const vmAddedMethod = (vmRealm) => languageProbes.vmAddedMethod(own(), vmRealm);

/** @returns {{value?: unknown, error?: string}} Another realm's `Object.prototype.toString` replaced (I11). */
export const vmObjToString = (vmRealm) => languageProbes.vmObjToString(own(), vmRealm);

/** @returns {{value?: unknown, error?: string}} Another realm's `Symbol.search` called with the owner's global expression as its receiver (N5). */
export const vmSearch = (vmRealm) => attempt(() => vmRealm.RegExp.prototype[Symbol.search].call(self.owner.re, "axb"));

/** @returns {{value?: unknown, error?: string}} The owner's global expression's `lastIndex` after another realm's `Symbol.search` was refused. */
export const vmSearchLastIndex = () => attempt(() => self.owner.re.lastIndex);

/**
 * Hand a bound built-in to another module to run: the bound method has no frame of the reader's, so the write is
 * judged for the module that read the view and the one executing (I8).
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome per hand-off.
 */
export const deputy = () => ({
	boundWriter: attempt(() => self.writer.invoke(Map.prototype.set.bind(self.owner.cfg.map, "d1", 1))),
	boundOwner: attempt(() => self.owner.invoke(Map.prototype.set.bind(self.owner.cfg.map, "d1", 1))),
	boundOpenWriter: attempt(() => self.writer.invoke(Map.prototype.set.bind(self.owner.open.map, "d1", 1))),
	giveToWriter: attempt(() => self.writer.setOn(self.owner.cfg.map)),
	giveToOwner: attempt(() => self.owner.setOn(self.owner.cfg.map))
});

/** @returns {{value?: unknown, error?: string}} Handing the frozen member's view to the writer to write through (I8, the other direction). */
export const frozenToWriter = () => attempt(() => self.writer.setOn(self.owner.cfg.map));

/** @returns {{value?: unknown, error?: string}} Handing the frozen member's map to the writer's own method that writes through what it is handed. */
export const frozenMapToWriter = () => attempt(() => self.writer.writeHanded(self.owner.cfg.map));

/** @returns {{value?: unknown, error?: string}} Reading `__proto__` through a frozen holder whose prototype is the owner's map (N7). */
export const protoDunder = () => attempt(() => self.owner.protoMap.__proto__);

/** @returns {{value?: unknown, error?: string}} Reading `__proto__` through the same frozen holder with `Object.getPrototypeOf`. */
export const protoGetPrototypeOf = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap));

/** @returns {{value?: unknown, error?: string}} Whether the `__proto__` read answers what `Object.getPrototypeOf` answers. */
export const protoDunderSame = () => attempt(() => self.owner.protoMap.__proto__ === Object.getPrototypeOf(self.owner.protoMap));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the prototype map through the `__proto__` read. */
export const protoDunderSet = () => attempt(() => self.owner.protoMap.__proto__.set("u", 1));

/** @returns {{value?: unknown, error?: string}} The platform's `TextDecoder` taking the frozen member's bytes (I9). */
export const nativeDecode = () => attempt(() => new TextDecoder().decode(self.owner.cfg.bytes));

/** @returns {{value?: unknown, error?: string}} The platform's hash taking the frozen member's bytes (I9). */
export const nativeHash = () => attempt(() => createHash("sha1").update(self.owner.cfg.bytes).digest("hex").slice(0, 6));

/** @returns {{value?: unknown, error?: string}} `fs.writeFileSync` taking the frozen member's bytes (I9). */
export const nativeFsWrite = () => attempt(() => (writeFileSync(devNull, self.owner.cfg.bytes), "ok"));

/** @returns {{value?: unknown, error?: string}} `util.types` classifying the frozen member's bytes and map (I9). */
export const nativeTypes = () => attempt(() => `${types.isUint8Array(self.owner.cfg.bytes)}/${types.isMap(self.owner.cfg.map)}`);

/**
 * Define a member the frozen holder holds fixed again, with the value it holds: a definition that changes nothing is
 * no write of the reader's, inside a run of its own as outside one.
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
