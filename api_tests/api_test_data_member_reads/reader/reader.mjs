/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/reader/reader.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:57:08-08:00 (1796212628)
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
export const frozenMapSet = () => attempt(() => self.owner.cfg.map.set("evil", 1));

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
export const openMapSet = () => attempt(() => self.owner.open.map.set("evil", 1));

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
export const protoMapSet = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap).set("evil", 1));

/** @returns {{value?: unknown, error?: string}} Reading an entry from the frozen holder's map through its prototype. */
export const protoMapGet = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap).get("a"));

/** @returns {{value?: unknown, error?: string}} Whether the frozen holder's prototype is a `Map` to the reader. */
export const protoMapIsMap = () => attempt(() => Object.getPrototypeOf(self.owner.protoMap) instanceof Map);

/** @returns {{value?: unknown, error?: string}} Reading the map a getter on the frozen holder returns. */
export const getterMapGet = () => attempt(() => self.owner.withGetter.map.get("a"));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the map a getter on the frozen holder returns. */
export const getterMapSet = () => attempt(() => self.owner.withGetter.map.set("evil", 1));

/** @returns {{value?: unknown, error?: string}} Reading the map a getter on the unfrozen holder returns. */
export const openGetterMapGet = () => attempt(() => self.owner.openGetter.map.get("a"));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the map a getter on the unfrozen holder returns. */
export const openGetterMapSet = () => attempt(() => self.owner.openGetter.map.set("evil", 1));

/**
 * Call a method the reader put on `Map.prototype` through the frozen member's map, and take it off again.
 * @returns {{value?: unknown, error?: string}} What the method gave, or the code a change it made was refused with.
 */
export const frozenMapProtoMethod = () =>
	attempt(() => {
		Map.prototype.__probeMethod = function () {
			this.set("evil", 1);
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
				this.set("evil", 1);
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
export const viaWriterFrozenSet = () => attempt(() => self.writer.handFrozen().map.set("evil", 1));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the unfrozen map the writer handed over. */
export const viaWriterOpenSet = () => attempt(() => self.writer.handOpen().map.set("evil", 1));
