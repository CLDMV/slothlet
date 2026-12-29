/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/enrollment.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:40-08:00 (1798581040)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Only a Proxy made through the registry's `front` is ever answered for by a brand call.
 *
 * @description
 * While an instance is up, `globalThis[Symbol.for("cldmv.slothlet.builtins")].front(target, handler, record)` makes a
 * Proxy and enrolls it with its record in one step. A brand call on it (`Map.prototype.get.call(front, k)`, a getter,
 * `ArrayBuffer.isView`) is answered by the record, reads nothing off the front, the
 * record or `Object.prototype`, and runs no trap. Nothing else can be enrolled: a real `Map`, a Proxy made with
 * `new Proxy`, a plain object and an existing node keep the answers they gave before a front was made over them. A
 * module's own `front` answers as far as the design's B11 says and no further. `Object.prototype.toString` is left as
 * the language's own by default (#981 D4): on a front it answers as on any Proxy. The host-code suite also runs with the
 * registry's `Object.prototype.toString` wrapper turned on, where a front's tag comes from its record's kind and a
 * refusal is compared by its error's class (the wrapper changes the engine's error text).
 *
 * Fixture `api_test_builtin_brand_enroll`: `owner` (a map and other built-ins), `maker` (makes fronts of its own),
 * each mounted with `api.add`.
 *
 * Contract (CONTRACTS.md, lane R, checked after writing; names otherwise from 981-design-v4.md B1/B3/B4):
 * - the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]` with `front`, `UNHANDLED` and `isWrapper`;
 * - a record's `call` receives a canonical key `"<Host>.prototype.<name>"` (as B4.4's `"Date.prototype.getTime"`) and
 *   the call's arguments as an array-like; typed-array keys may name `%TypedArray%` and a symbol key `Symbol.<name>` or
 *   `[Symbol.<name>]` (the test's native lookup accepts any of these);
 * - a record's `construct` receives `(name, args, newTarget)`, `name` the binding name (`"Uint8Array"`), `newTarget`
 *   the native constructor when the wrapper itself was `new.target`;
 * - kinds are the strings B4.2 lists (`"Map"`, `"Uint8Array"`, `"ArrayBuffer"`, `"DataView"`, `"Date"`, `"Error"`);
 *   any other string is ignored, so the tag and classifiers answer as for a Proxy of a plain object.
 * @module tests/vitests/suites/builtins/enrollment
 */

import path from "node:path";
import { types } from "node:util";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { setObjectToStringWrap } from "../../setup/builtin-brand-harness.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");
const TypedArray = Object.getPrototypeOf(Uint8Array);

/** The natives, captured before any instance of this file loads. */
const NATIVE = {
	Uint8Array: globalThis.Uint8Array,
	hosts: new Map(
		[
			["Map.prototype", Map.prototype],
			["%TypedArray%.prototype", TypedArray.prototype],
			["TypedArray.prototype", TypedArray.prototype],
			["Uint8Array.prototype", Uint8Array.prototype],
			["Date.prototype", Date.prototype]
		].map(([name, host]) => [name, Object.getOwnPropertyDescriptors(host)])
	)
};

/**
 * Run a call and report its answer or what it threw, by name and message.
 * @param {Function} fn - The call.
 * @returns {{value?: *, error?: {name: string, message: string}}} What it gave.
 */
function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: { name: error?.name, message: error?.message } };
	}
}

/**
 * An outcome with a refusal reduced to its error's class. While the registry's wrapper sits on
 * `Object.prototype.toString`, the engine names a receiver in its messages as `[object Map]` instead of `#<Map>` for
 * every object (#981 D4), so a refusal is compared by the error it is, not by its text.
 * @param {{value?: *, error?: {name: string, message: string}}} result - From {@link outcome}.
 * @returns {object} The outcome with only the error's name.
 */
function refusalKind(result) {
	return result.error === undefined ? result : { error: { name: result.error.name } };
}

/** Plain-JS answers, captured before any instance of this file loads. */
const PLAIN = {
	proxyGet: outcome(() => Map.prototype.get.call(new Proxy(new Map([["a", 1]]), {}), "a")),
	plainGet: outcome(() => Map.prototype.get.call({}, "a")),
	realGet: outcome(() => Map.prototype.get.call(new Map([["a", 1]]), "a")),
	objectTag: Object.prototype.toString.call({}),
	proxyTag: Object.prototype.toString.call(new Proxy(new Map(), {})),
	plainProxyTag: Object.prototype.toString.call(new Proxy({}, {})),
	byKind: {
		Uint8Array: new Uint8Array(1),
		DataView: new DataView(new ArrayBuffer(1)),
		ArrayBuffer: new ArrayBuffer(1),
		Map: new Map(),
		Date: new Date(0),
		Error: new Error("x"),
		// An unknown kind is ignored: the front answers as a Proxy of a plain object does.
		"Unknown kind": new Proxy({}, {})
	}
};

/**
 * {@link PLAIN_BY_KIND} with the registry's `Object.prototype.toString` wrapper turned on: the tag is the value's own.
 * @type {Record<string, object>}
 */
const PLAIN_BY_KIND_WRAPPED = Object.fromEntries(
	Object.entries(PLAIN.byKind).map(([kind, value]) => [
		kind,
		{
			isView: ArrayBuffer.isView(value),
			isError: typeof Error.isError === "function" ? Error.isError(value) : null,
			tag: Object.prototype.toString.call(value)
		}
	])
);

const PLAIN_BY_KIND = Object.fromEntries(
	Object.entries(PLAIN.byKind).map(([kind, value]) => [
		kind,
		{
			isView: ArrayBuffer.isView(value),
			isError: typeof Error.isError === "function" ? Error.isError(value) : null,
			// `Object.prototype.toString` is the language's own (#981 D4): a front over a plain object answers as a Proxy of
			// one does, whatever kind its record names.
			tag: PLAIN.plainProxyTag
		}
	])
);

/**
 * The registry, asserted present.
 * @returns {object} The registry.
 */
function registry() {
	const found = globalThis[REGISTRY];
	expect(found, "the process-wide built-ins registry while an instance is up").toBeTypeOf("object");
	return found;
}

/**
 * The native member a canonical key names, from the descriptors captured at file load.
 * @param {string} key - The canonical key.
 * @returns {Function|undefined} The native method or getter.
 */
function nativeFor(key) {
	const at = key.lastIndexOf(".prototype.");
	if (at < 0) return undefined;
	const descriptors = NATIVE.hosts.get(key.slice(0, at + ".prototype".length));
	if (!descriptors) return undefined;
	let name = key.slice(at + ".prototype.".length);
	const symbol = /^\[?Symbol\.(\w+)\]?$/.exec(name);
	if (symbol) name = Symbol[symbol[1]];
	const descriptor = descriptors[name];
	return descriptor?.value ?? descriptor?.get;
}

/**
 * A record that answers every key with the native member run on `target`.
 * @param {object} target - The object the record stands for.
 * @param {string} kind - The kind it names.
 * @returns {object} The record.
 */
function nativeRecord(target, kind) {
	return {
		call: (key, args) => {
			const fn = nativeFor(key);
			return fn ? Reflect.apply(fn, target, Array.from(args)) : registry().UNHANDLED;
		},
		kind: () => kind
	};
}

/**
 * A handler whose every trap is logged.
 * @param {string[]} log - Where trap names go.
 * @returns {ProxyHandler<object>} The handler.
 */
function loggingHandler(log) {
	return new Proxy(
		{},
		{
			get:
				(_target, trap) =>
				(...args) => {
					log.push(String(trap));
					return Reflect[trap](...args);
				}
		}
	);
}

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const PERMISSIONS = [
	{ name: "permissions off", permissions: null },
	{ name: "on, precise", permissions: { policy: "allow", caller: { attribution: "precise" } } },
	{ name: "on, fast", permissions: { policy: "allow", caller: { attribution: "fast" } } }
];

/**
 * Build an instance with the owner and the maker mounted as modules of their own.
 * @param {object} options - Instance options.
 * @returns {Promise<object>} The api.
 */
async function mount(options) {
	const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true, ...options });
	await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
	await api.slothlet.api.add("maker", path.join(FIXTURE, "maker"), { id: "maker" });
	return api;
}

describe.each(
	MODES.flatMap((mode) =>
		RUNTIMES.flatMap((runtime) =>
			[false, true].map((wrap) => ({ mode, runtime, wrap, toString: wrap ? "toString wrapped" : "toString as is" }))
		)
	)
)("built-ins registry enrollment, host code > $mode / $runtime / $toString", ({ mode, runtime, wrap }) => {
	let api;
	/** Refusals compare by text with `Object.prototype.toString` as is, by error class while it is wrapped. */
	const refusal = wrap ? refusalKind : (result) => result;
	const byKind = wrap ? PLAIN_BY_KIND_WRAPPED : PLAIN_BY_KIND;

	beforeAll(async () => {
		if (wrap) setObjectToStringWrap(true);
		api = await mount({ mode, runtime });
	});

	afterAll(async () => {
		api = await shutdownTestApi(api);
		if (wrap) {
			setObjectToStringWrap(false);
			expect(globalThis[REGISTRY].isWrapper(Object.prototype.toString)).toBe(false);
		}
	});

	it(`has the registry's Object.prototype.toString wrapper ${wrap ? "installed" : "left off"}`, () => {
		expect(registry().isWrapper(Object.prototype.toString)).toBe(wrap);
	});

	it("returns a Proxy whose brand calls its record answers with the canonical key and the arguments", () => {
		const seen = [];
		const answer = {};
		const front = registry().front(
			{},
			{},
			{
				call: (key, args) => {
					seen.push([key, ...Array.from(args)]);
					return answer;
				},
				kind: () => "Map"
			}
		);
		expect(types.isProxy(front)).toBe(true);
		expect(Map.prototype.get.call(front, "k")).toBe(answer);
		expect(seen).toEqual([["Map.prototype.get", "k"]]);
	});

	it("answers a getter through the record", () => {
		const map = new Map([
			["a", 1],
			["b", 2]
		]);
		const front = registry().front({}, {}, nativeRecord(map, "Map"));
		expect(Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(front)).toBe(map.size);
	});

	it("gives the language's refusal when the record leaves a key unserved", () => {
		const front = registry().front(new Map([["a", 1]]), {}, { call: () => registry().UNHANDLED, kind: () => "Map" });
		expect(refusal(outcome(() => Map.prototype.get.call(front, "a")))).toEqual(refusal(PLAIN.proxyGet));
	});

	it("gives the language's refusal for a record without a call", () => {
		const front = registry().front(new Map([["a", 1]]), {}, {});
		expect(refusal(outcome(() => Map.prototype.get.call(front, "a")))).toEqual(refusal(PLAIN.proxyGet));
	});

	it("reads the record's members once, when the front is made", () => {
		let reads = 0;
		const record = {
			get call() {
				reads++;
				return () => "first";
			},
			kind: () => "Map"
		};
		const front = registry().front({}, {}, record);
		const afterFront = reads;
		Object.defineProperty(record, "call", { value: () => "second" });
		expect(Map.prototype.get.call(front, "a")).toBe("first");
		expect(Map.prototype.get.call(front, "a")).toBe("first");
		expect(reads).toBe(afterFront);
	});

	it("keeps the answers of objects a front is made over: a real map, a Proxy, a plain object, a node", () => {
		const realMap = new Map([["a", 1]]);
		const proxy = new Proxy(new Map([["a", 1]]), {});
		const plainObject = {};
		const node = api.owner.map;
		const ask = () => ({
			realMap: outcome(() => Map.prototype.get.call(realMap, "a")),
			proxy: outcome(() => Map.prototype.get.call(proxy, "a")),
			plainObject: outcome(() => Map.prototype.get.call(plainObject, "a")),
			node: outcome(() => Map.prototype.get.call(node, "a"))
		});
		const before = ask();
		for (const target of [realMap, proxy, plainObject, node]) registry().front(target, {}, { call: () => "answered", kind: () => "Map" });
		const after = ask();
		expect(after).toEqual(before);
		expect(refusal(after.realMap)).toEqual(refusal(PLAIN.realGet));
		expect(refusal(after.proxy)).toEqual(refusal(PLAIN.proxyGet));
		expect(refusal(after.plainObject)).toEqual(refusal(PLAIN.plainGet));
	});

	it("keeps the tags of a plain object and of a Proxy made with new Proxy", () => {
		expect(Object.prototype.toString.call({})).toBe(PLAIN.objectTag);
		expect(Object.prototype.toString.call(new Proxy(new Map(), {}))).toBe(PLAIN.proxyTag);
	});

	it.each(Object.keys(PLAIN_BY_KIND))("classifies a front by the kind its record names: %s", (kind) => {
		const front = registry().front({}, {}, { kind: () => kind });
		expect({
			isView: ArrayBuffer.isView(front),
			isError: typeof Error.isError === "function" ? Error.isError(front) : null,
			tag: Object.prototype.toString.call(front)
		}).toEqual(byKind[kind]);
	});

	it("ignores a kind that is not a string", () => {
		const front = registry().front({}, {}, { kind: () => ({ toString: () => "Map" }) });
		expect(Object.prototype.toString.call(front)).toBe(byKind["Unknown kind"].tag);
	});

	it("answers the typed-array tag getter from the kind", () => {
		const tagOf = Object.getOwnPropertyDescriptor(TypedArray.prototype, Symbol.toStringTag).get;
		const front = registry().front({}, {}, { kind: () => "Uint8Array" });
		expect(tagOf.call(front)).toBe(tagOf.call(PLAIN.byKind.Uint8Array));
	});

	it("builds over a buffer-kind front with the record's construct and the native as new.target", () => {
		const made = new Uint8Array([5, 6]);
		const calls = [];
		const front = registry().front(
			{},
			{},
			{
				kind: () => "ArrayBuffer",
				construct: (key, args, newTarget) => {
					calls.push({ key, args: Array.from(args), newTarget });
					return made;
				}
			}
		);
		expect(new Uint8Array(front)).toBe(made);
		expect(calls).toHaveLength(1);
		expect(calls[0].key).toBe("Uint8Array");
		expect(calls[0].args[0]).toBe(front);
		expect(calls[0].newTarget).toBe(NATIVE.Uint8Array);
	});

	it("copies a typed-array-kind front without running the record's construct", () => {
		const target = new Uint8Array([7, 8]);
		let constructs = 0;
		const record = nativeRecord(target, "Uint8Array");
		record.construct = () => {
			constructs++;
			return new Uint8Array(0);
		};
		const front = registry().front(target, {}, record);
		const copy = new Uint8Array(front);
		const plainCopy = new Uint8Array(target);
		expect([...copy]).toEqual([...plainCopy]);
		expect(copy.buffer).not.toBe(target.buffer);
		expect(constructs).toBe(0);
	});

	it("runs no trap of a front during a brand call", () => {
		const log = [];
		const map = new Map([["a", 1]]);
		const front = registry().front(map, loggingHandler(log), nativeRecord(map, "Map"));
		const dateFront = registry().front(new Date(0), loggingHandler(log), nativeRecord(new Date(0), "Date"));
		const bytesFront = registry().front(new Uint8Array(2), loggingHandler(log), nativeRecord(new Uint8Array(2), "Uint8Array"));
		log.length = 0;
		Map.prototype.get.call(front, "a");
		Map.prototype.has.call(front, "a");
		Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(front);
		Date.prototype.getTime.call(dateFront);
		ArrayBuffer.isView(bytesFront);
		// As is, `Object.prototype.toString` reads `Symbol.toStringTag` through the Proxy, as on any Proxy.
		if (wrap) Object.prototype.toString.call(front);
		Object.getOwnPropertyDescriptor(TypedArray.prototype, "length").get.call(bytesFront);
		expect(log).toEqual([]);
	});

	it("never runs a getter put on Object.prototype during a brand call", () => {
		const keys = [
			...Object.getOwnPropertyNames(Symbol)
				.map((name) => Symbol[name])
				.filter((value) => typeof value === "symbol"),
			Symbol.for("cldmv.slothlet.brand"),
			Symbol.for("cldmv.slothlet.record"),
			Symbol.for("cldmv.slothlet.front")
		].filter((key) => !Object.prototype.hasOwnProperty.call(Object.prototype, key));
		const ran = [];
		const map = new Map([["a", 1]]);
		const front = registry().front({}, {}, nativeRecord(map, "Map"));
		const bytesFront = registry().front({}, {}, nativeRecord(new Uint8Array(2), "Uint8Array"));
		for (const key of keys) {
			Object.defineProperty(Object.prototype, key, {
				configurable: true,
				get() {
					ran.push(String(key));
					return undefined;
				}
			});
		}
		try {
			Map.prototype.get.call(front, "a");
			Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(front);
			ArrayBuffer.isView(bytesFront);
			// As is, `Object.prototype.toString` reads `Symbol.toStringTag` through the Proxy, as on any Proxy.
			if (wrap) Object.prototype.toString.call(front);
			Object.getOwnPropertyDescriptor(TypedArray.prototype, Symbol.toStringTag).get.call(bytesFront);
		} finally {
			for (const key of keys) delete Object.prototype[key];
		}
		expect(ran).toEqual([]);
	});
});

describe.each(MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => PERMISSIONS.map((entry) => ({ mode, runtime, ...entry })))))(
	"built-ins registry enrollment, a module's own fronts > $mode / $runtime / $name",
	({ mode, runtime, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await mount({ mode, runtime, ...(permissions ? { permissions } : {}) });
		});

		afterAll(async () => {
			api = await shutdownTestApi(api);
		});

		it("reaches the registry from module code", async () => {
			expect(await api.maker.hasRegistry()).toBe(true);
		});

		it("answers its own front through its record, classified by the kind it names", async () => {
			const { get, byKind } = await api.maker.ownFront();
			expect(get).toEqual({ value: ["Map.prototype.get", "k"] });
			expect(byKind).toEqual(PLAIN_BY_KIND);
		});

		it("builds over its own buffer-kind front with its record, and copies a typed-array-kind front", async () => {
			const answers = await api.maker.construct();
			const plainCopy = new Uint8Array(new Uint8Array([7, 8]));
			expect(answers).toEqual({
				bufferConstructs: 1,
				fromBufferIsMade: true,
				viewConstructs: 0,
				fromView: { value: { values: [...plainCopy], shared: false, isMade: false } }
			});
		});

		it("changes no answer about objects it did not make through front", async () => {
			const { before, after } = await api.maker.others();
			expect(after).toEqual(before);
			expect(after.realMap).toEqual({ value: PLAIN.realGet.value });
			expect(after.objectTag).toBe(PLAIN.objectTag);
			expect(after.proxyTag).toBe(PLAIN.proxyTag);
			expect(after.proxy.error?.name).toBe(PLAIN.proxyGet.error.name);
			expect(after.plainObject.error?.name).toBe(PLAIN.plainGet.error.name);
		});
	}
);
