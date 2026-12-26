/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/probe.mjs
 *	@Date: 2026-11-30T21:15:30-08:00 (1796102130)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child-process helpers for the multi-copy suites: a snapshot of every own descriptor of the brand
 * hosts, taken before any copy of slothlet loads, the registry's state, mounting the fixture, and the result line.
 *
 * @description
 * Imports nothing from slothlet, so a child takes its snapshot before the first copy loads. The hosts are the brand
 * families' hosts (design v4, B2 tier 1): the snapshot is what "the natives" mean in every assertion.
 * @module api_test_builtin_brand_copies/lib/probe
 */

import path from "node:path";
import { pathToFileURL } from "node:url";

const TypedArray = Object.getPrototypeOf(Uint8Array);
const TYPED = [
	Int8Array,
	Uint8Array,
	Uint8ClampedArray,
	Int16Array,
	Uint16Array,
	Int32Array,
	Uint32Array,
	Float32Array,
	Float64Array,
	BigInt64Array,
	BigUint64Array,
	...(typeof Float16Array === "function" ? [Float16Array] : [])
];

/**
 * The brand hosts by name, each with the keys to record (`null` = every own key).
 * @returns {Array<[string, object, Array<string|symbol>|null]>} The hosts.
 */
function hosts() {
	const list = [
		["Map.prototype", Map.prototype, null],
		["Set.prototype", Set.prototype, null],
		["WeakMap.prototype", WeakMap.prototype, null],
		["WeakSet.prototype", WeakSet.prototype, null],
		["WeakRef.prototype", WeakRef.prototype, null],
		["Date", Date, null],
		["Date.prototype", Date.prototype, null],
		["ArrayBuffer", ArrayBuffer, null],
		["ArrayBuffer.prototype", ArrayBuffer.prototype, null],
		["SharedArrayBuffer.prototype", SharedArrayBuffer.prototype, null],
		["%TypedArray%", TypedArray, null],
		["%TypedArray%.prototype", TypedArray.prototype, null],
		["DataView", DataView, null],
		["DataView.prototype", DataView.prototype, null],
		["RegExp.prototype", RegExp.prototype, null],
		["Boolean.prototype", Boolean.prototype, null],
		["Number.prototype", Number.prototype, null],
		["String.prototype", String.prototype, null],
		["Symbol.prototype", Symbol.prototype, null],
		["BigInt.prototype", BigInt.prototype, null],
		["Error", Error, null],
		["Object.prototype", Object.prototype, ["toString"]],
		["Atomics", Atomics, null],
		["globalThis", globalThis, ["Date", "DataView", ...TYPED.map((ctor) => ctor.name)]]
	];
	for (const ctor of TYPED) {
		list.push([ctor.name, ctor, null], [`${ctor.name}.prototype`, ctor.prototype, null]);
	}
	return list;
}

/**
 * Every own descriptor of every brand host, as found now.
 * @returns {Map<string, Map<string|symbol, PropertyDescriptor>>} Host name → key → descriptor.
 */
export function snapshot() {
	const out = new Map();
	for (const [name, host, keys] of hosts()) {
		const row = new Map();
		for (const key of keys ?? Reflect.ownKeys(host)) row.set(key, Reflect.getOwnPropertyDescriptor(host, key));
		out.set(name, row);
	}
	return out;
}

/**
 * The `host.key` names whose own descriptor differs from the snapshot now (changed, added or gone).
 * @param {Map<string, Map<string|symbol, PropertyDescriptor>>} taken - A {@link snapshot}.
 * @returns {string[]} The names, sorted.
 */
export function changedSince(taken) {
	const changed = [];
	for (const [name, host, keys] of hosts()) {
		const before = taken.get(name);
		const now = new Set(keys ?? Reflect.ownKeys(host));
		for (const key of before.keys()) now.add(key);
		for (const key of now) {
			const a = before.get(key);
			const b = Reflect.getOwnPropertyDescriptor(host, key);
			const same =
				a === b ||
				(a !== undefined &&
					b !== undefined &&
					a.value === b.value &&
					a.get === b.get &&
					a.set === b.set &&
					a.writable === b.writable &&
					a.enumerable === b.enumerable &&
					a.configurable === b.configurable);
			if (!same) changed.push(`${name}.${String(key)}`);
		}
	}
	return changed.sort();
}

/** The registry's global key (design v4, B1). */
export const REGISTRY_KEY = Symbol.for("cldmv.slothlet.builtins");

/**
 * The state the multi-copy suites assert: whether a registry is there, its `status()`, whether `Map.prototype.get`
 * still holds the snapshot's function, and what differs from the snapshot.
 * @param {Map<string, Map<string|symbol, PropertyDescriptor>>} taken - A {@link snapshot}.
 * @returns {{hasRegistry: boolean, installed: (boolean|null), cycle: (number|null), unavailable: (string[]|null), mapGetNative: boolean, changed: string[]}} The state.
 */
export function state(taken) {
	const registry = globalThis[REGISTRY_KEY];
	let status;
	try {
		status = registry ? registry.status() : null;
	} catch {
		status = null;
	}
	return {
		hasRegistry: registry !== undefined,
		installed: status ? status.installed : null,
		cycle: status ? status.cycle : null,
		unavailable: status && status.unavailable ? [...status.unavailable] : null,
		mapGetNative: Map.prototype.get === taken.get("Map.prototype").get("get").value,
		changed: changedSince(taken)
	};
}

/**
 * Mount the fixture on one copy of slothlet: the root module, then owner and reader with `api.add`.
 * @param {Function} slothlet - That copy's default export.
 * @param {string} root - The fixture's directory (inside that copy for a second copy).
 * @param {{mode?: string, runtime?: string, attribution?: string, ids?: boolean}} options - Instance options.
 * @returns {Promise<object>} The api.
 */
export async function mount(slothlet, root, options = {}) {
	const { api, readerError } = await mountKeeping(slothlet, root, options);
	if (readerError) throw new Error(`the reader did not mount: ${readerError}`);
	return api;
}

/**
 * {@link mount}, keeping the instance when the reader fails to mount: the reader's error is reported instead.
 * @param {Function} slothlet - That copy's default export.
 * @param {string} root - The fixture's directory.
 * @param {{mode?: string, runtime?: string, attribution?: string, ids?: boolean, reader?: boolean}} options - Instance
 * options; `reader: false` mounts the owner only.
 * @returns {Promise<{api: object, readerError: (string|null)}>} The api and the reader's mount error, if any.
 */
export async function mountKeeping(slothlet, root, { mode = "eager", runtime = "async", attribution, ids = true, reader = true } = {}) {
	const permissions = attribution ? { policy: "allow", caller: { attribution } } : undefined;
	const api = await slothlet({ base: path.join(root, "api"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.slothlet.api.add("owner", path.join(root, "owner"), ids ? { id: "owner" } : undefined);
	let readerError = null;
	if (reader) {
		try {
			await api.slothlet.api.add("reader", path.join(root, "reader"), ids ? { id: "reader" } : undefined);
		} catch (error) {
			readerError = `${error?.code ?? error?.name}: ${String(error?.message ?? error).slice(0, 400)}`;
		}
	}
	return { api, readerError };
}

/**
 * The owner's file imported as a plain module (outside slothlet), and the answers plain JavaScript gives.
 * @param {string} root - The fixture's directory.
 * @returns {Promise<{get: *, at: *, time: number, forEach: Array, peek: object}>} The plain answers.
 */
export async function plainAnswers(root) {
	const owner = await import(`${pathToFileURL(path.join(root, "owner", "owner.mjs")).href}?plain-twin`);
	const forEach = [];
	owner.map.forEach((value, key) => forEach.push([key, value]));
	return { get: owner.map.get("a"), at: owner.bytes.at(0), time: owner.date.getTime(), forEach, peek: owner.peek() };
}

/**
 * Run a step and report its value or the code of what it threw.
 * @param {Function} step - The step (may return a promise).
 * @returns {Promise<{value?: *, error?: string}>} The outcome.
 */
export async function attempt(step) {
	try {
		return { value: await step() };
	} catch (error) {
		return { error: error?.code ?? error?.name ?? String(error) };
	}
}

/** The marker the parent looks for on the result line. */
export const RESULT_MARK = "@@BRAND-COPIES-RESULT@@";

/**
 * Print the result line and end the process (a dropped instance may keep handles open).
 * @param {object} result - The result.
 * @returns {void}
 */
export function finish(result) {
	process.stdout.write(`\n${RESULT_MARK}${JSON.stringify(result)}\n`, () => process.exit(0));
}

/**
 * The child's arguments: one JSON object in argv[2].
 * @returns {object} The arguments.
 */
export function args() {
	return JSON.parse(process.argv[2] ?? "{}");
}
