/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_brand_gaps/lib/rows.mjs
 *	@Date: 2026-12-01T07:08:33-08:00 (1796137713)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T07:19:59-08:00 (1796138399)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain tables for the run brand-call suites: classes extending built-in data types, and the steps run
 * on their instances both through the member path (`x.get(k)`) and as brand calls (`Map.prototype.get.call(x, k)`).
 * The same functions run on plain classes (the twin) and on what slothlet hands out.
 * @module api_test_run_brand_gaps.lib.rows
 */

/** The `%TypedArray%` intrinsic. */
const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * A getter of a built-in prototype, as the language defines it.
 * @param {object} proto - The prototype.
 * @param {string|symbol} name - The accessor.
 * @returns {Function} The getter.
 */
const getterOf = (proto, name) => Object.getOwnPropertyDescriptor(proto, name).get;

/**
 * Run `fn` and report its answer, or the kind of error it threw.
 * @param {function(): *} fn - The step.
 * @returns {{value: *}|{threw: string}} The outcome.
 */
export function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { threw: error instanceof TypeError ? "TypeError" : String(error?.name ?? typeof error) };
	}
}

/**
 * Fresh classes extending built-in data types.
 * @returns {Record<string, Function>} The classes.
 */
export function makeClasses() {
	class Box extends Map {}
	class Bag extends Set {}
	class When extends Date {}
	class Bytes extends Uint8Array {}
	class Pattern extends RegExp {}
	class SecretBox extends Map {
		#hidden = 3;
		/**
		 * @returns {number} The private field.
		 */
		secret() {
			return this.#hidden;
		}
	}
	return { Box, Bag, When, Bytes, Pattern, SecretBox };
}

/**
 * Per class: how an instance is made, and the steps run on it through the member path and as brand calls. Each step
 * runs on a fresh instance. A step answering the instance itself answers `true` (`=== x`).
 * @type {Array<{id: string, cls: string, builtin: string, make: function(Function): object, steps: Array<[string, function(object): *, function(object): *]>}>}
 */
export const INSTANCE_ROWS = [
	{
		id: "map",
		cls: "Box",
		builtin: "Map",
		make: (C) => new C([["a", 1]]),
		steps: [
			["get", (x) => x.get("a"), (x) => Map.prototype.get.call(x, "a")],
			["set", (x) => [x.set("b", 2) === x, x.get("b")], (x) => [Map.prototype.set.call(x, "b", 2) === x, Map.prototype.get.call(x, "b")]],
			["has", (x) => x.has("a"), (x) => Map.prototype.has.call(x, "a")],
			["delete", (x) => [x.delete("a"), x.has("a")], (x) => [Map.prototype.delete.call(x, "a"), Map.prototype.has.call(x, "a")]],
			["size", (x) => x.size, (x) => getterOf(Map.prototype, "size").call(x)],
			["keys", (x) => [...x.keys()], (x) => [...Map.prototype.keys.call(x)]],
			[
				"forEach",
				(x) => {
					const seen = [];
					x.forEach((v, k, m) => seen.push([k, v, m === x]));
					return seen;
				},
				(x) => {
					const seen = [];
					Map.prototype.forEach.call(x, (v, k, m) => seen.push([k, v, m === x]));
					return seen;
				}
			],
			["clear", (x) => [x.clear(), x.size], (x) => [Map.prototype.clear.call(x), getterOf(Map.prototype, "size").call(x)]],
			["refused by another kind", (x) => Set.prototype.has.call(x, "a"), (x) => Set.prototype.has.call(x, "a")]
		]
	},
	{
		id: "set",
		cls: "Bag",
		builtin: "Set",
		make: (C) => new C([1]),
		steps: [
			["add", (x) => [x.add(2) === x, x.has(2)], (x) => [Set.prototype.add.call(x, 2) === x, Set.prototype.has.call(x, 2)]],
			["has", (x) => x.has(1), (x) => Set.prototype.has.call(x, 1)],
			["delete", (x) => [x.delete(1), x.has(1)], (x) => [Set.prototype.delete.call(x, 1), Set.prototype.has.call(x, 1)]],
			["size", (x) => x.size, (x) => getterOf(Set.prototype, "size").call(x)],
			["values", (x) => [...x.values()], (x) => [...Set.prototype.values.call(x)]],
			["clear", (x) => [x.clear(), x.size], (x) => [Set.prototype.clear.call(x), getterOf(Set.prototype, "size").call(x)]],
			["refused by another kind", (x) => Map.prototype.get.call(x, 1), (x) => Map.prototype.get.call(x, 1)]
		]
	},
	{
		id: "date",
		cls: "When",
		builtin: "Date",
		make: (C) => new C(0),
		steps: [
			["getTime", (x) => x.getTime(), (x) => Date.prototype.getTime.call(x)],
			["setTime", (x) => [x.setTime(5), x.getTime()], (x) => [Date.prototype.setTime.call(x, 5), Date.prototype.getTime.call(x)]],
			["toISOString", (x) => x.toISOString(), (x) => Date.prototype.toISOString.call(x)],
			["getUTCFullYear", (x) => x.getUTCFullYear(), (x) => Date.prototype.getUTCFullYear.call(x)],
			["refused by another kind", (x) => Map.prototype.get.call(x, 1), (x) => Map.prototype.get.call(x, 1)]
		]
	},
	{
		id: "typed array",
		cls: "Bytes",
		builtin: "Uint8Array",
		make: (C) => new C(4),
		steps: [
			["fill", (x) => [x.fill(7) === x, x[0], x[3]], (x) => [TypedArray.prototype.fill.call(x, 7) === x, x[0], x[3]]],
			["set", (x) => [x.set([1, 2]), x[0], x[1]], (x) => [TypedArray.prototype.set.call(x, [1, 2]), x[0], x[1]]],
			["length", (x) => x.length, (x) => getterOf(TypedArray.prototype, "length").call(x)],
			["at", (x) => (x.fill(4), x.at(-1)), (x) => (TypedArray.prototype.fill.call(x, 4), TypedArray.prototype.at.call(x, -1))],
			["join", (x) => x.join(","), (x) => TypedArray.prototype.join.call(x, ",")],
			["values", (x) => [...x.values()], (x) => [...TypedArray.prototype.values.call(x)]],
			["refused by another kind", (x) => Date.prototype.getTime.call(x), (x) => Date.prototype.getTime.call(x)]
		]
	},
	{
		id: "regexp",
		cls: "Pattern",
		builtin: "RegExp",
		make: (C) => new C("a+", "g"),
		steps: [
			["test", (x) => [x.test("caa"), x.lastIndex], (x) => [RegExp.prototype.test.call(x, "caa"), x.lastIndex]],
			["exec", (x) => x.exec("xaay")?.[0], (x) => RegExp.prototype.exec.call(x, "xaay")?.[0]],
			["source", (x) => x.source, (x) => getterOf(RegExp.prototype, "source").call(x)],
			["flags", (x) => x.flags, (x) => getterOf(RegExp.prototype, "flags").call(x)],
			["replace", (x) => "caab".replace(x, "-"), (x) => RegExp.prototype[Symbol.replace].call(x, "caab", "-")],
			["refused by another kind", (x) => Map.prototype.get.call(x, 1), (x) => Map.prototype.get.call(x, 1)]
		]
	},
	{
		id: "map with #private fields",
		cls: "SecretBox",
		builtin: "Map",
		make: (C) => new C([["a", 1]]),
		steps: [
			["get", (x) => x.get("a"), (x) => Map.prototype.get.call(x, "a")],
			["set", (x) => [x.set("b", 2) === x, x.get("b")], (x) => [Map.prototype.set.call(x, "b", 2) === x, Map.prototype.get.call(x, "b")]],
			["size", (x) => x.size, (x) => getterOf(Map.prototype, "size").call(x)],
			["secret", (x) => x.secret(), (x) => x.secret()],
			["refused by another kind", (x) => Set.prototype.has.call(x, "a"), (x) => Set.prototype.has.call(x, "a")]
		]
	}
];

/**
 * Make an instance of each class and run each step on a fresh one, through the member path and as a brand call.
 * @param {Record<string, Function>} classes - The classes, plain or as slothlet hands them out.
 * @returns {Record<string, object>} Per row: whether an instance is one of its class and of the built-in, and each
 *   step's `{member, brand}` outcome.
 */
export function runInstanceRows(classes) {
	const seen = {};
	for (const row of INSTANCE_ROWS) {
		const C = classes[row.cls];
		const probe = row.make(C);
		const steps = {};
		for (const [name, member, brand] of row.steps) {
			steps[name] = { member: outcome(() => member(row.make(C))), brand: outcome(() => brand(row.make(C))) };
		}
		seen[row.id] = {
			instanceOfClass: probe instanceof C,
			instanceOfBuiltin: probe instanceof globalThis[row.builtin],
			steps
		};
	}
	return seen;
}
