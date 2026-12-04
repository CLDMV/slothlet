/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-mocks.test.vitest.mjs
 *	@Date: 2026-12-01T14:00:00-08:00 (1796162400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T17:05:52-08:00 (1796173552)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stubbing libraries work on a swapped constructor's statics as on the language's: sinon's `stub`, `spy`
 * and `replace`, `node:test`'s `mock.method`, and the "save the descriptor, assign, define it back" idiom, each with its
 * restore, before, during and after an instance's life and with two instances.
 *
 * @description
 * While an instance is up `globalThis.Date` is the registry's wrapper W. Its statics must be data properties with the
 * language's descriptor shape, because these libraries read the descriptor and expect a `value`. A change made through W
 * stays on W until the last shutdown, so a restore made on W, before or after the last shutdown, is the last word: the
 * language's constructor is never changed by it. The next cycle copies the language's statics onto W afresh.
 *
 * Each case is a list of steps. The plain twin runs the same steps with loading and shutting down as no-ops, and the
 * observations made while an instance is up, and the final state, are compared with it. An observation is only made
 * where plain JS and slothlet are meant to agree: after the last shutdown a change made on W is not reached, in that
 * cycle's gap or in a later cycle (BUILTINS.md, "Mocks and fake timers"), so no observation is made there.
 *
 * Between cases the harness calls sinon's `restore()` and `node:test`'s `mock.restoreAll()`, which puts back every
 * descriptor each mock ever saved, on W too, as a suite with that `afterEach` does.
 * @module tests/vitests/suites/builtins/constructor-statics-mocks
 */

import path from "node:path";
import { mock } from "node:test";
import sinon from "sinon";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const NATIVE_DATE = globalThis.Date;
const NATIVE_U8 = globalThis.Uint8Array;
const NATIVE_DATAVIEW = globalThis.DataView;
const NOW = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
const FAKE = 42;

/**
 * The libraries. Each reads `globalThis.Date` when it makes its change, and undoes it on what it read.
 * @type {Record<string, function(): {change: function(): void, observe: function(): *, undo: function(): void}>}
 */
const LIBRARIES = {
	"sinon.stub"() {
		let stub;
		return {
			change: () => {
				stub = sinon.stub(globalThis.Date, "now").returns(FAKE);
			},
			observe: () => Date.now() === FAKE,
			undo: () => stub.restore()
		};
	},
	"sinon.spy"() {
		let spy;
		return {
			change: () => {
				spy = sinon.spy(globalThis.Date, "now");
			},
			observe: () => {
				const before = spy.callCount;
				Date.now();
				return spy.callCount - before;
			},
			undo: () => spy.restore()
		};
	},
	"sinon.replace"() {
		const sandbox = sinon.createSandbox();
		return {
			change: () => {
				sandbox.replace(globalThis.Date, "now", () => FAKE);
			},
			observe: () => Date.now() === FAKE,
			undo: () => sandbox.restore()
		};
	},
	"node:test mock.method"() {
		let fn;
		return {
			change: () => {
				fn = mock.method(globalThis.Date, "now", () => FAKE);
			},
			observe: () => Date.now() === FAKE,
			undo: () => fn.mock.restore()
		};
	},
	"save, assign, define back"() {
		let D;
		let saved;
		return {
			change: () => {
				D = globalThis.Date;
				saved = Object.getOwnPropertyDescriptor(D, "now");
				D.now = () => FAKE;
			},
			observe: () => Date.now() === FAKE,
			undo: () => Object.defineProperty(D, "now", saved)
		};
	}
};

/**
 * The steps. `L1`/`L2` load an instance, `S1`/`S2` shut it down, `C` makes the change, `U` undoes it, `O` observes.
 * Each `O` is placed where plain JS and slothlet are meant to agree.
 */
const SEQUENCES = {
	"changed before load, undone after the last shutdown": ["C", "O", "L1", "O", "S1", "U", "O"],
	"changed and undone while up": ["L1", "C", "O", "U", "O", "S1", "O"],
	"changed while up, undone after the last shutdown": ["L1", "C", "O", "S1", "U", "O"],
	"changed while up, undone in the next cycle": ["L1", "C", "O", "S1", "L2", "U", "O", "S2", "O"],
	"changed and undone after the last shutdown": ["L1", "S1", "C", "O", "U", "O"],
	"two instances: changed while both up, undone between their shutdowns": ["L1", "L2", "C", "O", "S1", "O", "U", "O", "S2", "O"],
	"two instances: changed with one up, undone after both shut down": ["L1", "C", "O", "L2", "O", "S1", "O", "S2", "U", "O"]
};

/**
 * The final state: what the global `Date` and the language's `Date` answer for `now`.
 * @returns {object} The answers.
 */
function finalState() {
	const descriptor = Object.getOwnPropertyDescriptor(Date, "now");
	return {
		dateIsLanguages: globalThis.Date === NATIVE_DATE,
		nowIsLanguages: Date.now === NOW.value,
		nativeNowIsLanguages: Object.getOwnPropertyDescriptor(NATIVE_DATE, "now").value === NOW.value,
		descriptor: { ...descriptor, value: descriptor.value === NOW.value ? "the language's" : typeof descriptor.value },
		real: Date.now() !== FAKE
	};
}

/** Put the language's `Date` and its `now` back. */
function restoreNatives() {
	sinon.restore();
	mock.restoreAll();
	globalThis.Date = NATIVE_DATE;
	Object.defineProperty(NATIVE_DATE, "now", NOW);
}

describe.each(["eager", "lazy"])("builtins > stubbing libraries on a swapped constructor's statics > %s", (mode) => {
	const instances = [];

	afterEach(async () => {
		for (const api of instances.splice(0)) await api.shutdown();
		restoreNatives();
	});

	/**
	 * Run a sequence of steps with one library.
	 * @param {string[]} steps - The steps.
	 * @param {string} name - The library.
	 * @param {boolean} withSlothlet - False for the plain twin.
	 * @returns {Promise<{observed: Array, error: string|null, final: object|null}>} What was seen.
	 */
	async function play(steps, name, withSlothlet) {
		const library = LIBRARIES[name]();
		const apis = {};
		const observed = [];
		try {
			for (const step of steps) {
				if (step === "C") library.change();
				else if (step === "U") library.undo();
				else if (step === "O") observed.push(library.observe());
				else if (step[0] === "L") {
					if (!withSlothlet) continue;
					apis[step[1]] = await slothlet({ base: path.join(FIXTURE, "base"), mode, silent: true });
					instances.push(apis[step[1]]);
					observed.push(globalThis[REGISTRY].isWrapper(globalThis.Date) ? "up" : "not up");
				} else if (step[0] === "S") {
					if (!withSlothlet) {
						observed.push("down");
						continue;
					}
					const api = apis[step[1]];
					instances.splice(instances.indexOf(api), 1);
					await api.shutdown();
					observed.push("down");
				}
			}
		} catch (error) {
			return { observed, error: `${error.constructor.name}: ${error.message}`, final: null };
		}
		return { observed, error: null, final: finalState() };
	}

	for (const [sequence, steps] of Object.entries(SEQUENCES)) {
		for (const name of Object.keys(LIBRARIES)) {
			it(`${name}: ${sequence}, as in plain JS`, async () => {
				const plain = await play(steps, name, false);
				restoreNatives();
				expect(plain.error).toBe(null);
				const actual = await play(steps, name, true);
				expect(actual.error).toBe(null);
				// The plain twin has no instance to report as up.
				expect(actual.observed.filter((entry) => entry !== "up")).toEqual(plain.observed);
				expect(actual.final).toEqual(plain.final);
				expect(actual.final.nativeNowIsLanguages).toBe(true);
			});
		}
	}
});

/** Every own static of a constructor, as `[key, descriptor]`, with `length`, `name` and `prototype` left out. */
function statics(C) {
	return Reflect.ownKeys(C)
		.filter((key) => key !== "length" && key !== "name" && key !== "prototype")
		.map((key) => [String(key), Object.getOwnPropertyDescriptor(C, key)]);
}

describe("builtins > a swapped constructor's statics have the language's descriptors", () => {
	// Every swapped constructor: a static of the language's taken for a mock would be an accessor on the wrapper.
	const SWAPPED = [
		"Date",
		"DataView",
		"Int8Array",
		"Uint8Array",
		"Uint8ClampedArray",
		"Int16Array",
		"Uint16Array",
		"Int32Array",
		"Uint32Array",
		"Float16Array",
		"Float32Array",
		"Float64Array",
		"BigInt64Array",
		"BigUint64Array"
	];
	const CONSTRUCTORS = {
		Date: NATIVE_DATE,
		Uint8Array: NATIVE_U8,
		DataView: NATIVE_DATAVIEW,
		...Object.fromEntries(SWAPPED.filter((name) => typeof globalThis[name] === "function").map((name) => [name, globalThis[name]]))
	};
	const PLAIN = Object.fromEntries(Object.entries(CONSTRUCTORS).map(([name, C]) => [name, statics(C)]));

	it("each static is the same data property as on the language's constructor, in this cycle and the next", async () => {
		for (let cycle = 0; cycle < 2; cycle++) {
			const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
			try {
				for (const name of Object.keys(CONSTRUCTORS)) {
					expect(globalThis[REGISTRY].isWrapper(globalThis[name]), name).toBe(true);
					expect(statics(globalThis[name]), `${name}, cycle ${cycle}`).toEqual(PLAIN[name]);
				}
			} finally {
				await api.shutdown();
			}
		}
	});
});
