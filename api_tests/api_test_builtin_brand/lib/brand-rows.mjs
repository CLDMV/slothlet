/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/lib/brand-rows.mjs
 *	@Date: 2026-11-30T21:15:48-08:00 (1796102148)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T02:17:08-08:00 (1796120228)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain-JS tables for the built-in brand behaviour suites: one entry per family, each with the values
 * it covers, how to reset and read them in place, and an argument row per member. Rows are generated from the
 * prototype on the running Node: every own method or getter whose language member refuses a Proxy over a real
 * instance (or answers it differently without consulting it) gets a row, so a member a newer Node adds gets one too.
 *
 * @description
 * The same file is the plain twin: the suites run each row on a fresh value made here, with no slothlet involved,
 * and that outcome is the expected value. The fixture's modules run the same rows on slothlet nodes.
 * @module api_tests/api_test_builtin_brand/lib/brand-rows
 */

import { types } from "node:util";

const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * The owner's raw objects, told by identity: a `WeakSet` kept on the global object under a `Symbol.for` key, so the
 * copy of this file slothlet loads for the owner and the copy the harness imports share it. A copy of one of these
 * objects (a run's own copy, say) is not in it, where an own marker would have been copied with the object. The set's
 * `add` and `has` are taken by whichever copy makes it first (the harness, before any instance installs anything).
 * @type {{add: function(object): void, has: function(*): boolean}}
 */
const RAW_OBJECTS = (() => {
	const key = Symbol.for("cldmv.test.builtinBrand.rawObjects");
	const known = Reflect.get(globalThis, key);
	if (known !== undefined) return known;
	const set = new WeakSet();
	const add = WeakSet.prototype.add;
	const has = WeakSet.prototype.has;
	const objects = Object.freeze({
		add: (value) => void Reflect.apply(add, set, [value]),
		has: (value) => Reflect.apply(has, set, [value])
	});
	Reflect.defineProperty(globalThis, key, { value: objects });
	return objects;
})();

/**
 * Note an object as one of the owner's raw objects.
 * @param {object} value - The object.
 * @returns {object} The object.
 */
export function markRaw(value) {
	RAW_OBJECTS.add(value);
	return value;
}

/** Values the fixture's callbacks were called with. */
const CALLBACK_SEEN = [];

/**
 * Note a callback's arguments and receiver.
 * @param {*} receiver - `this`.
 * @param {Array<*>} args - The arguments.
 * @returns {void}
 */
function note(receiver, args) {
	CALLBACK_SEEN.push(receiver, ...args);
}

/**
 * How many of the given values are an owner's raw object (not a Proxy, noted with {@link markRaw}).
 * @param {Array<*>} values - The values.
 * @returns {number} The count.
 */
export function rawCount(values) {
	let count = 0;
	for (const value of values) {
		if ((typeof value !== "object" && typeof value !== "function") || value === null) continue;
		if (types.isProxy(value)) continue;
		if (RAW_OBJECTS.has(value)) count++;
	}
	return count;
}

/**
 * Whether a value is of a kind whose internal data holds no reference to another object (a date, a regular expression,
 * a buffer, a typed array, a `DataView`, a boxed primitive): slothlet passes such a value from one module to another as
 * it is when it has no member of its own beyond its kind's (the fixture's values have none).
 * @param {*} value - The value.
 * @returns {boolean} True for such a kind.
 */
export function isOpaqueData(value) {
	if ((typeof value !== "object" && typeof value !== "function") || value === null || types.isProxy(value)) return false;
	return (
		types.isDate(value) ||
		types.isRegExp(value) ||
		types.isAnyArrayBuffer(value) ||
		types.isArrayBufferView(value) ||
		types.isBoxedPrimitive(value)
	);
}

/**
 * Take what the fixture's callbacks saw since the last take.
 * @returns {Array<*>} The values.
 */
export function takeCallbackSeen() {
	return CALLBACK_SEEN.splice(0);
}

/** Bytes every buffer-like value starts with. */
const BYTES = [1, 2, 3, 4, 5, 6, 7, 8];

/**
 * Make a value of one kind, fresh, in its starting state.
 * @type {Record<string, () => object>}
 */
export const MAKE = {
	map: () =>
		new Map([
			["a", 1],
			["b", 2]
		]),
	registry: () =>
		new Registry([
			["a", 1],
			["b", 2]
		]),
	set: () => new Set([1, 2, 3]),
	weakMap: () => new WeakMap(),
	weakSet: () => new WeakSet(),
	weakRef: () => new WeakRef(WEAK_TARGET),
	date: () => new Date(0),
	ab: () => {
		const buffer = new ArrayBuffer(8, { maxByteLength: 16 });
		new Uint8Array(buffer).set(BYTES);
		return buffer;
	},
	sab: () => {
		const buffer = new SharedArrayBuffer(8, { maxByteLength: 16 });
		new Uint8Array(buffer).set(BYTES);
		return buffer;
	},
	u8: () => new Uint8Array(BYTES),
	dv: () => new DataView(new Uint8Array(BYTES).buffer),
	re: () => /a-b/,
	bool: () => new Boolean(true),
	num: () => new Number(1.5),
	str: () => new String("ab"),
	sym: () => Object(Symbol("s")),
	big: () => Object(5n),
	err: () => new Error("e"),
	i32: () => new Int32Array(new SharedArrayBuffer(16))
};

/** A `Map` subclass: a module's class instance (the instance route). */
export class Registry extends Map {
	label() {
		return "registry";
	}
}

/** What the `WeakRef` holds: kept alive by this module. */
const WEAK_TARGET = { n: 1 };

/**
 * Put a value back into its starting state without replacing it (its identity is what a node holds).
 * @param {string} kind - The kind.
 * @param {object} value - The value, raw.
 * @returns {void}
 */
export function resetInPlace(kind, value) {
	switch (kind) {
		case "map":
		case "registry":
			value.clear();
			value.set("a", 1).set("b", 2);
			return;
		case "set":
			value.clear();
			value.add(1).add(2).add(3);
			return;
		case "date":
			value.setTime(0);
			return;
		case "ab":
			if (!value.detached) {
				value.resize(8);
				new Uint8Array(value).set(BYTES);
			}
			return;
		case "sab":
			new Uint8Array(value, 0, 8).set(BYTES);
			return;
		case "u8":
			value.set(BYTES);
			return;
		case "dv":
			new Uint8Array(value.buffer).set(BYTES);
			return;
		case "re":
			value.compile("a-b");
			value.lastIndex = 0;
			return;
		case "i32":
			value.fill(0);
			return;
		default:
			return;
	}
}

/**
 * Describe a value as plain data, so two outcomes can be compared with `toEqual`.
 * @param {*} value - Anything.
 * @param {number} [depth=0] - Nesting depth.
 * @returns {*} Plain data.
 */
export function shape(value, depth = 0) {
	if (value === null) return null;
	const type = typeof value;
	if (type === "undefined") return { undefined: true };
	if (type === "number") return Number.isNaN(value) ? "NaN" : Object.is(value, -0) ? "-0" : value;
	if (type === "bigint") return `${value}n`;
	if (type === "symbol") return `Symbol(${value.description})`;
	if (type === "string" || type === "boolean") return value;
	if (type === "function") return "function";
	if (depth > 3) return "object";
	const tag = Object.prototype.toString.call(value);
	if (typeof value.next === "function" && !Array.isArray(value)) {
		const steps = [];
		for (let i = 0; i < 32; i++) {
			const step = value.next();
			if (step.done) break;
			steps.push(shape(step.value, depth + 1));
		}
		return { tag, steps };
	}
	switch (tag) {
		case "[object Map]":
			return { tag, entries: Array.from(value, ([k, v]) => [shape(k, depth + 1), shape(v, depth + 1)]) };
		case "[object Set]":
			return { tag, values: Array.from(value, (v) => shape(v, depth + 1)) };
		case "[object Date]":
			return { tag, time: shape(value.getTime()) };
		case "[object ArrayBuffer]":
		case "[object SharedArrayBuffer]":
			if (value.detached === true) return { tag, detached: true };
			return { tag, byteLength: value.byteLength, bytes: Array.from(new Uint8Array(value.slice(0))) };
		case "[object DataView]":
			return { tag, byteLength: value.byteLength, byteOffset: value.byteOffset };
		case "[object RegExp]":
			return { tag, text: String(value) };
		case "[object Error]":
			return { tag, name: value.name, message: value.message };
		default:
			break;
	}
	if (ArrayBuffer.isView(value) || /^\[object (?:Big)?(?:Int|Uint|Float)\d+(?:Clamped)?Array\]$/.test(tag)) {
		return { tag, values: Array.from(value, (v) => shape(v, depth + 1)) };
	}
	if (Array.isArray(value)) {
		const out = { tag, items: value.map((v) => shape(v, depth + 1)) };
		if ("index" in value) out.index = value.index;
		return out;
	}
	if (tag === "[object Boolean]" || tag === "[object Number]" || tag === "[object String]" || tag === "[object BigInt]") {
		return { tag, primitive: shape(value.valueOf()) };
	}
	const out = { tag };
	for (const key of Object.keys(value)) out[key] = shape(value[key], depth + 1);
	return out;
}

/**
 * Run a step and describe how it ended.
 * @param {() => *} step - The step.
 * @returns {Promise<object>} `{ value }` or `{ threw, code }`.
 */
export async function outcome(step) {
	try {
		return { value: shape(await step()) };
	} catch (error) {
		return { threw: error?.name ?? typeof error, code: error?.code ?? null };
	}
}

/**
 * Argument rows: by family, then key. A key with no entry is called with no arguments.
 * @type {Record<string, Record<string, () => Array<*>>>}
 */
const ARGS = {
	Map: {
		get: () => ["a"],
		set: () => ["c", 3],
		has: () => ["a"],
		delete: () => ["a"],
		forEach: () => [
			function (...a) {
				note(this, a);
			}
		],
		getOrInsert: () => ["z", 9],
		getOrInsertComputed: () => ["z", () => 9]
	},
	Set: {
		has: () => [1],
		add: () => [4],
		delete: () => [1],
		forEach: () => [
			function (...a) {
				note(this, a);
			}
		],
		union: () => [new Set([9])],
		intersection: () => [new Set([1, 9])],
		difference: () => [new Set([1])],
		symmetricDifference: () => [new Set([1, 9])],
		isSubsetOf: () => [new Set([1, 2, 3, 4])],
		isSupersetOf: () => [new Set([1])],
		isDisjointFrom: () => [new Set([9])]
	},
	WeakMap: {
		get: () => [{}],
		set: () => [{}, 1],
		has: () => [{}],
		delete: () => [{}],
		getOrInsert: () => [{}, 1],
		getOrInsertComputed: () => [{}, () => 1]
	},
	WeakSet: { add: () => [{}], has: () => [{}], delete: () => [{}] },
	WeakRef: {},
	Date: { "[Symbol.toPrimitive]": () => ["number"], setTime: () => [5] },
	ArrayBuffer: { slice: () => [0, 4], resize: () => [4] },
	SharedArrayBuffer: { slice: () => [0, 4], grow: () => [8] },
	TypedArray: {
		at: () => [-1],
		copyWithin: () => [0, 4, 6],
		every: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v > 0;
			}
		],
		fill: () => [7, 1, 3],
		filter: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v % 2 === 0;
			}
		],
		find: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v > 2;
			}
		],
		findIndex: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v > 2;
			}
		],
		findLast: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v < 5;
			}
		],
		findLastIndex: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v < 5;
			}
		],
		forEach: () => [
			function (...a) {
				note(this, a);
			}
		],
		includes: () => [3],
		indexOf: () => [3],
		join: () => ["-"],
		lastIndexOf: () => [3],
		map: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v * 2;
			}
		],
		reduce: () => [
			function (a, b, ...r) {
				note(this, r);
				return a + b;
			}
		],
		reduceRight: () => [
			function (a, b, ...r) {
				note(this, r);
				return a * 10 + b;
			}
		],
		set: () => [[9, 9], 2],
		slice: () => [1, 3],
		some: () => [
			function (v, ...a) {
				note(this, [v, ...a]);
				return v > 7;
			}
		],
		sort: () => [(a, b) => b - a],
		subarray: () => [2, 5],
		with: () => [0, 9]
	},
	Uint8Array: { setFromBase64: () => ["CQkJ"], setFromHex: () => ["0909"] },
	DataView: {},
	RegExp: { exec: () => ["xa-by"], compile: () => ["c+", "i"] },
	Boolean: {},
	Number: { toExponential: () => [2], toFixed: () => [2], toPrecision: () => [3], toString: () => [2] },
	String: {},
	Symbol: { "[Symbol.toPrimitive]": () => ["default"] },
	BigInt: { toString: () => [2] },
	Classifiers: {},
	Atomics: {
		add: () => [0, 2],
		and: () => [0, 1],
		compareExchange: () => [0, 0, 3],
		exchange: () => [0, 4],
		load: () => [0],
		notify: () => [0, 1],
		or: () => [0, 1],
		store: () => [0, 6],
		sub: () => [0, 1],
		wait: () => [0, 1, 0],
		waitAsync: () => [0, 1, 0],
		xor: () => [0, 1]
	}
};

/** Members that change their receiver: a write at the node's path. Everything else is a read. */
const WRITES = {
	Map: ["set", "delete", "clear", "getOrInsert", "getOrInsertComputed"],
	Set: ["add", "delete", "clear"],
	WeakMap: ["set", "delete", "getOrInsert", "getOrInsertComputed"],
	WeakSet: ["add", "delete"],
	ArrayBuffer: ["resize", "transfer", "transferToFixedLength"],
	SharedArrayBuffer: ["grow"],
	TypedArray: ["copyWithin", "fill", "reverse", "set", "sort"],
	Uint8Array: ["setFromBase64", "setFromHex"],
	RegExp: ["compile"],
	Atomics: ["add", "and", "compareExchange", "exchange", "notify", "or", "store", "sub", "xor"]
};

/** Members a row skips on node routes, with the reason (they are run where noted instead). */
export const NODE_ROUTE_SKIPS = {
	"ArrayBuffer.prototype.transfer": "detaches the owner's buffer for every later row; run on a handed fresh buffer",
	"ArrayBuffer.prototype.transferToFixedLength": "detaches the owner's buffer for every later row; run on a handed fresh buffer"
};

/**
 * The families: the host object, the family's name in the tables, and the kinds of value its rows run on.
 * `call: "arg0"` families take the value as argument 0 instead of the receiver.
 * @type {Record<string, Array<{family: string, label: string, host: () => object, kinds: string[], call?: string}>>}
 */
export const SUITES = {
	map: [{ family: "Map", label: "Map.prototype", host: () => Map.prototype, kinds: ["map", "registry"] }],
	set: [{ family: "Set", label: "Set.prototype", host: () => Set.prototype, kinds: ["set"] }],
	weak: [
		{ family: "WeakMap", label: "WeakMap.prototype", host: () => WeakMap.prototype, kinds: ["weakMap"] },
		{ family: "WeakSet", label: "WeakSet.prototype", host: () => WeakSet.prototype, kinds: ["weakSet"] },
		{ family: "WeakRef", label: "WeakRef.prototype", host: () => WeakRef.prototype, kinds: ["weakRef"] }
	],
	date: [{ family: "Date", label: "Date.prototype", host: () => Date.prototype, kinds: ["date"] }],
	buffers: [
		{ family: "ArrayBuffer", label: "ArrayBuffer.prototype", host: () => ArrayBuffer.prototype, kinds: ["ab"] },
		{ family: "SharedArrayBuffer", label: "SharedArrayBuffer.prototype", host: () => SharedArrayBuffer.prototype, kinds: ["sab"] }
	],
	typedarray: [
		{ family: "TypedArray", label: "%TypedArray%.prototype", host: () => TypedArray.prototype, kinds: ["u8"] },
		{ family: "Uint8Array", label: "Uint8Array.prototype", host: () => Uint8Array.prototype, kinds: ["u8"] }
	],
	dataview: [{ family: "DataView", label: "DataView.prototype", host: () => DataView.prototype, kinds: ["dv"] }],
	regexp: [{ family: "RegExp", label: "RegExp.prototype", host: () => RegExp.prototype, kinds: ["re"] }],
	boxed: [
		{ family: "Boolean", label: "Boolean.prototype", host: () => Boolean.prototype, kinds: ["bool"] },
		{ family: "Number", label: "Number.prototype", host: () => Number.prototype, kinds: ["num"] },
		{ family: "String", label: "String.prototype", host: () => String.prototype, kinds: ["str"] },
		{ family: "Symbol", label: "Symbol.prototype", host: () => Symbol.prototype, kinds: ["sym"] },
		{ family: "BigInt", label: "BigInt.prototype", host: () => BigInt.prototype, kinds: ["big"] }
	],
	atomics: [{ family: "Atomics", label: "Atomics", host: () => Atomics, kinds: ["i32"], call: "arg0" }],
	classifiers: [
		{
			family: "Classifiers",
			label: "classifier",
			host: classifierHost,
			kinds: [
				"u8",
				"dv",
				"ab",
				"sab",
				"i32",
				"date",
				"err",
				"map",
				"registry",
				"set",
				"weakMap",
				"weakSet",
				"weakRef",
				"re",
				"bool",
				"num",
				"str",
				"sym",
				"big"
			],
			call: "arg0",
			force: true
		}
	]
};

/**
 * The classifiers, each read live at call time and called with the value as its argument: `ArrayBuffer.isView`,
 * `Error.isError` (where the engine has it), `Object.prototype.toString`, the `%TypedArray%` tag getter.
 * @returns {object} Name → function.
 */
function classifierHost() {
	const host = {
		isView: (value) => ArrayBuffer.isView(value),
		toString: (value) => Object.prototype.toString.call(value),
		typedArrayTag: (value) => Reflect.getOwnPropertyDescriptor(TypedArray.prototype, Symbol.toStringTag).get.call(value)
	};
	if (typeof Error.isError === "function") host.isError = (value) => Error.isError(value);
	return host;
}

/**
 * A key as written in the tables (`"[Symbol.iterator]"` for a well-known symbol).
 * @param {string|symbol} key - The key.
 * @returns {string} Its name.
 */
export function keyName(key) {
	return typeof key === "symbol" ? `[${key.description}]` : key;
}

/**
 * The key a table name stands for.
 * @param {string} name - A name from {@link keyName}.
 * @returns {string|symbol} The key.
 */
export function keyOf(name) {
	const match = /^\[Symbol\.(\w+)\]$/.exec(name);
	return match ? Symbol[match[1]] : name;
}

/**
 * Find one suite entry by family name.
 * @param {string} family - The family.
 * @returns {object} The entry.
 */
export function entryOf(family) {
	for (const entries of Object.values(SUITES)) for (const entry of entries) if (entry.family === family) return entry;
	throw new Error(`no family ${family}`);
}

/**
 * How the language's member behaves on a Proxy over a real instance whose traps log: `"brand"` (refuses before any
 * trap runs), `"answers"` (returns without a trap but not the instance's answer), `"generic"` (reads through traps)
 * or `"same"`.
 * @param {object} entry - The suite entry.
 * @param {string} name - The key's name.
 * @returns {string} The class.
 */
export function classify(entry, name) {
	const key = keyOf(name);
	const descriptor = Reflect.getOwnPropertyDescriptor(entry.host(), key);
	const fn = descriptor.get ?? descriptor.value;
	const kind = entry.kinds[0];
	const args = argsFor(entry.family, name);
	const invoke = (target) => {
		if (entry.call === "arg0") return fn.apply(undefined, [target, ...args]);
		return descriptor.get ? fn.call(target) : fn.apply(target, args);
	};
	let raw;
	try {
		raw = JSON.stringify(shape(invoke(MAKE[kind]())));
	} catch (error) {
		raw = `throws ${error?.name}`;
	}
	const log = [];
	const handler = new Proxy(
		{},
		{
			get:
				(_target, trap) =>
				(...rest) => {
					log.push(trap);
					return Reflect[trap](...rest);
				}
		}
	);
	try {
		const answer = JSON.stringify(shape(invoke(new Proxy(MAKE[kind](), handler))));
		if (log.length > 0) return "generic";
		return answer === raw ? "same" : "answers";
	} catch {
		return log.length === 0 ? "brand" : "generic";
	}
}

/**
 * The arguments of a row: its own entry in the table, else the defaults.
 * @param {string} family - The family.
 * @param {string} name - The key's name.
 * @returns {Array<*>} Fresh arguments.
 */
function argsFor(family, name) {
	const table = ARGS[family] ?? {};
	return Object.prototype.hasOwnProperty.call(table, name) ? table[name]() : defaultArgs(family, name);
}

/**
 * Arguments for a key with no row: DataView `get*` read offset 0, `set*` write 1 there.
 * @param {string} family - The family.
 * @param {string} name - The key's name.
 * @returns {Array<*>} The arguments.
 */
function defaultArgs(family, name) {
	if (family === "DataView" && name.startsWith("get")) return [0];
	if (family === "DataView" && name.startsWith("set")) return [0, name.includes("Big") ? 1n : 1];
	if (family === "Date" && name.startsWith("set")) return [1];
	return [];
}

/**
 * Whether the running Node gives the entry's host any own member the classification could see: a function value or a
 * getter, other than `constructor` (and, for an argument-0 family, the two excluded statics). A Node that lacks the
 * family's own members — the `Uint8Array` base64/hex pair needs Node 26 — has nothing to classify, and the suites
 * skip its entry there; a Node that HAS members but classifies none of them is a behaviour change to catch, and the
 * suites still fail on it.
 * @param {object} entry - The suite entry.
 * @returns {boolean} Whether at least one classifiable own member exists.
 */
export function hasClassifiableMembers(entry) {
	const host = entry.host();
	for (const key of Reflect.ownKeys(host)) {
		if (key === "constructor") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(host, key);
		if (typeof descriptor.value !== "function" && typeof descriptor.get !== "function") continue;
		const name = keyName(key);
		if (entry.call === "arg0" && (name === "isLockFree" || name === "pause")) continue;
		return true;
	}
	return false;
}

/**
 * Every row of one suite entry: each own member the language refuses on a Proxy (or answers without it), as found
 * on the running Node.
 * @param {object} entry - The suite entry.
 * @returns {Array<object>} Rows: `{ family, label, name, getter, access, kind, call, id }`.
 */
export function rowsOf(entry) {
	const host = entry.host();
	const rows = [];
	for (const key of Reflect.ownKeys(host)) {
		if (key === "constructor") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(host, key);
		if (typeof descriptor.value !== "function" && typeof descriptor.get !== "function") continue;
		const name = keyName(key);
		if (entry.call === "arg0" && (name === "isLockFree" || name === "pause")) continue;
		const cls = entry.force ? "answers" : classify(entry, name);
		if (cls !== "brand" && cls !== "answers") continue;
		const write =
			(WRITES[entry.family] ?? []).includes(name) ||
			(entry.family === "Date" && name.startsWith("set")) ||
			(entry.family === "DataView" && name.startsWith("set"));
		for (const kind of entry.kinds) {
			rows.push({
				family: entry.family,
				label: entry.label,
				name,
				getter: typeof descriptor.get === "function",
				access: write ? "write" : "read",
				cls,
				kind,
				call: entry.call ?? "receiver",
				id: `${entry.label}.${name} on ${kind}`
			});
		}
	}
	return rows;
}

/**
 * The brand call of a row on a target: the language's member (as installed now) called with the target as receiver
 * (or argument 0).
 * @param {object} row - A row from {@link rowsOf}.
 * @param {object} target - The value or a node of it.
 * @returns {*} What the call returns.
 */
export function brandCall(row, target) {
	const entry = entryOf(row.family);
	const descriptor = Reflect.getOwnPropertyDescriptor(entry.host(), keyOf(row.name));
	const args = argsFor(row.family, row.name);
	if (row.call === "arg0") return descriptor.value.apply(undefined, [target, ...args]);
	return row.getter ? descriptor.get.call(target) : descriptor.value.apply(target, args);
}

/**
 * The same operation through the target's own member path: `target[key](...args)` or `target[key]`; for an
 * argument-0 static, the element read or write at the index the row names.
 * @param {object} row - A row from {@link rowsOf}.
 * @param {object} target - The value or a node of it.
 * @returns {*} What the operation returns.
 */
export function memberCall(row, target) {
	const args = argsFor(row.family, row.name);
	if (row.family === "Classifiers") return "no member path";
	if (row.call === "arg0") {
		if (row.access === "write") return (target[args[0]] = 1);
		return target[args[0]];
	}
	const key = keyOf(row.name);
	if (row.getter) return target[key];
	return target[key](...args);
}

/**
 * The plain twin of a row: run it on a fresh value, no slothlet involved.
 * @param {object} row - A row from {@link rowsOf}.
 * @returns {Promise<{brand: object, state: *, initial: *}>} What it returned and the value's state afterwards.
 */
export async function twinOf(row) {
	const value = MAKE[row.kind]();
	const initial = shape(MAKE[row.kind]());
	const brand = await outcome(() => brandCall(row, value));
	const twin = { brand, state: shape(value), initial };
	if (row.family === "Classifiers" && row.name === "toString") twin.proxyBrand = await outcome(() => proxyTag(value));
	return twin;
}

/**
 * Whether a value is a Proxy (a node or a view, as a caller holds it).
 * @param {*} value - The value.
 * @returns {boolean} True for a Proxy.
 */
export function isProxyValue(value) {
	return (typeof value === "object" || typeof value === "function") && value !== null && types.isProxy(value);
}

/**
 * What `Object.prototype.toString` answers for a Proxy whose reads give the value's own answers: the language reads
 * `Symbol.toStringTag` through the Proxy, and a Proxy has no slot of its own, so a kind tagged only by its slot (a date,
 * an error, a regular expression, a boxed number, string or boolean) answers `[object Object]`. slothlet leaves
 * `Object.prototype.toString` as the language's own (#981 D4), so this is what a caller holding a node or a view gets.
 * @param {object} value - The value.
 * @returns {string} The tag.
 */
export function proxyTag(value) {
	const tag = value[Symbol.toStringTag];
	return typeof tag === "string" ? `[object ${tag}]` : "[object Object]";
}
