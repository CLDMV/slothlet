/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-premocked.test.vitest.mjs
 *	@Date: 2026-12-01T15:46:39-08:00 (1796168799)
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
 * @fileoverview A static mocked on the language's constructor before an instance loads, and restored while one is up,
 * answers with the language's value at once through the swapped constructor, as in plain JS.
 *
 * @description
 * `vi.spyOn(Date, "now")`, sinon's `stub`, `node:test`'s `mock.method` and a plain `Date.now = fake` made before the
 * first instance loads all sit on the language's `Date`. While an instance is up `globalThis.Date` is the registry's
 * wrapper W, and the library restores either on the object it read (the language's `Date`) or, for the plain
 * assignment, through the global binding (W). Either way `Date.now()` must be the language's clock right after the
 * restore, and the language's `Date.now` must be its own afterwards.
 *
 * Each case is a list of steps. The plain twin runs the same steps with loading and shutting down as no-ops, and the
 * observations and the final state are compared with it.
 *
 * The second block re-mocks such a key on W while it is up with a data descriptor (an `Object.defineProperty` stub,
 * `vi.spyOn`), and restores it: the stub is reached, the language's `Date` is untouched, and the restore brings the
 * earlier mock back, as in plain JS.
 * @module tests/vitests/suites/builtins/constructor-statics-premocked
 */

import path from "node:path";
import { mock } from "node:test";
import sinon from "sinon";
import { describe, it, expect, afterEach, vi } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const NATIVE_DATE = globalThis.Date;
const NOW = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
const FAKE = 42;
const OTHER = 7;

/**
 * The libraries, each mocking `Date.now` on the `Date` it reads when it makes its change.
 * @type {Record<string, function(): {change: function(): void, undo: function(): void}>}
 */
const LIBRARIES = {
	"vi.spyOn"() {
		let spy;
		return {
			change: () => {
				spy = vi.spyOn(globalThis.Date, "now").mockReturnValue(FAKE);
			},
			undo: () => spy.mockRestore()
		};
	},
	"sinon.stub"() {
		let stub;
		return {
			change: () => {
				stub = sinon.stub(globalThis.Date, "now").returns(FAKE);
			},
			undo: () => stub.restore()
		};
	},
	"node:test mock.method"() {
		let fn;
		return {
			change: () => {
				fn = mock.method(globalThis.Date, "now", () => FAKE);
			},
			undo: () => fn.mock.restore()
		};
	},
	"assignment, restored through the global binding"() {
		let saved;
		return {
			change: () => {
				saved = Date.now;
				Date.now = () => FAKE;
			},
			undo: () => {
				Date.now = saved;
			}
		};
	}
};

/** `C` mocks, `U` restores, `O` observes, `L`/`S` load and shut down an instance. */
const SEQUENCES = {
	"restored while up": ["C", "O", "L1", "O", "U", "O", "S1", "O"],
	"restored after the last shutdown": ["C", "O", "L1", "O", "S1", "O", "U", "O"],
	"restored while up, in the next cycle": ["C", "L1", "O", "S1", "L2", "O", "U", "O", "S2", "O"],
	"two instances, restored between their shutdowns": ["C", "L1", "L2", "O", "S1", "O", "U", "O", "S2", "O"],
	"two instances, restored with both up": ["C", "L1", "O", "L2", "U", "O", "S1", "O", "S2", "O"]
};

/** What `Date.now()` answers (the fake, or the language's clock), and whether `Date.now` is the language's function. */
function observe() {
	const now = Date.now();
	const clock = now === FAKE ? "fake" : now === OTHER ? "other" : Math.abs(now - NOW.value.call(NATIVE_DATE)) < 60_000 ? "real" : now;
	return `${clock}${Date.now === NOW.value ? " (the language's)" : ""}`;
}

/**
 * The final state.
 * @returns {object} The answers.
 */
function finalState() {
	return {
		dateIsLanguages: globalThis.Date === NATIVE_DATE,
		nowIsLanguages: Date.now === NOW.value,
		nativeNow: Object.getOwnPropertyDescriptor(NATIVE_DATE, "now").value === NOW.value,
		clock: observe()
	};
}

/** Put the language's `Date` and its `now` back. */
function restoreNatives() {
	vi.restoreAllMocks();
	sinon.restore();
	mock.restoreAll();
	globalThis.Date = NATIVE_DATE;
	Object.defineProperty(NATIVE_DATE, "now", NOW);
}

describe.each(["eager", "lazy"])("builtins > a static mocked before load, around a swapped constructor > %s", (mode) => {
	const instances = [];

	afterEach(async () => {
		for (const api of instances.splice(0)) await api.shutdown();
		restoreNatives();
	});

	/**
	 * Run steps with one action table.
	 * @param {string[]} steps - The steps.
	 * @param {object} actions - `C`, `U` and any other step letters, as functions.
	 * @param {boolean} withSlothlet - False for the plain twin.
	 * @returns {Promise<{observed: Array, error: string|null, final: object|null}>} What was seen.
	 */
	async function play(steps, actions, withSlothlet) {
		const apis = {};
		const observed = [];
		try {
			for (const step of steps) {
				if (step === "O") observed.push(observe());
				else if (actions[step] !== undefined) actions[step]();
				else if (step[0] === "L") {
					if (!withSlothlet) continue;
					apis[step[1]] = await slothlet({ base: path.join(FIXTURE, "base"), mode, silent: true });
					instances.push(apis[step[1]]);
					expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
				} else if (step[0] === "S") {
					if (!withSlothlet) continue;
					const api = apis[step[1]];
					instances.splice(instances.indexOf(api), 1);
					await api.shutdown();
				}
			}
		} catch (error) {
			return { observed, error: `${error.constructor.name}: ${error.message}`, final: null };
		}
		return { observed, error: null, final: finalState() };
	}

	for (const [sequence, steps] of Object.entries(SEQUENCES)) {
		for (const name of Object.keys(LIBRARIES)) {
			it(`${name}, mocked before load and ${sequence}: as in plain JS`, async () => {
				const plainLibrary = LIBRARIES[name]();
				const plain = await play(steps, { C: plainLibrary.change, U: plainLibrary.undo }, false);
				restoreNatives();
				expect(plain.error).toBe(null);
				const library = LIBRARIES[name]();
				const actual = await play(steps, { C: library.change, U: library.undo }, true);
				expect(actual.error).toBe(null);
				expect(actual.observed).toEqual(plain.observed);
				expect(actual.final).toEqual(plain.final);
				expect(actual.final.nativeNow).toBe(true);
			});
		}
	}

	/** Re-mocks of `Date.now` made on the global `Date` while an instance is up, over a key mocked before load. */
	const REMOCKS = {
		"a data stub defined and its descriptor defined back"() {
			let D;
			let saved;
			return {
				R: () => {
					D = globalThis.Date;
					saved = Object.getOwnPropertyDescriptor(D, "now");
					Object.defineProperty(D, "now", { value: () => OTHER, writable: true, enumerable: false, configurable: true });
				},
				B: () => Object.defineProperty(D, "now", saved)
			};
		},
		"vi.spyOn"() {
			let spy;
			return {
				R: () => {
					spy = vi.spyOn(globalThis.Date, "now").mockReturnValue(OTHER);
				},
				B: () => spy.mockRestore()
			};
		}
	};
	const REMOCK_SEQUENCES = {
		"re-mocked and put back while up": ["C", "L1", "O", "R", "O", "B", "O", "S1", "O", "U", "O"],
		"re-mocked while up, put back after the last shutdown": ["C", "L1", "R", "O", "S1", "O", "B", "U", "O"]
	};
	for (const [sequence, steps] of Object.entries(REMOCK_SEQUENCES)) {
		for (const name of Object.keys(REMOCKS)) {
			it(`a key mocked before load, ${name} ${sequence}: as in plain JS, the language's Date untouched`, async () => {
				const make = () => {
					const first = LIBRARIES["sinon.stub"]();
					return { C: first.change, U: first.undo, ...REMOCKS[name]() };
				};
				const plain = await play(steps, make(), false);
				restoreNatives();
				expect(plain.error).toBe(null);
				let nativeDuring;
				const actions = make();
				const remock = actions.R;
				actions.R = () => {
					remock();
					nativeDuring = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now").value();
				};
				const actual = await play(steps, actions, true);
				expect(actual.error).toBe(null);
				expect(nativeDuring).toBe(FAKE);
				// The plain twin's last answers before the restore of the first mock are the earlier mock's: compared in full.
				if (sequence.endsWith("while up")) expect(actual.observed).toEqual(plain.observed);
				else expect(actual.observed[0]).toBe(plain.observed[0]);
				expect(actual.final).toEqual(plain.final);
			});
		}
	}

	/**
	 * Once the mock is restored, the static is a plain copy again: sinon stubs it (it needs a data property). After a
	 * restore made on the language's `Date` that holds from the next instance on; after a restore assigned through the
	 * global `Date`, at once.
	 */
	const RESTUB_SEQUENCES = {
		"restored while up, stubbed with sinon in the next cycle": ["C", "L1", "U", "S1", "L2", "T", "O", "V", "O", "S2", "O"],
		"restored after the last shutdown, stubbed with sinon in the next cycle": ["C", "L1", "S1", "U", "L2", "T", "O", "V", "O", "S2", "O"]
	};
	for (const [sequence, steps] of Object.entries(RESTUB_SEQUENCES)) {
		for (const name of Object.keys(LIBRARIES)) {
			it(`${name}, mocked before load and ${sequence}: as in plain JS`, async () => {
				const make = () => {
					const first = LIBRARIES[name]();
					let stub;
					return {
						C: first.change,
						U: first.undo,
						T: () => {
							stub = sinon.stub(globalThis.Date, "now").returns(OTHER);
						},
						V: () => stub.restore()
					};
				};
				const plain = await play(steps, make(), false);
				restoreNatives();
				expect(plain.error).toBe(null);
				expect(plain.observed).toEqual(["other", "real (the language's)", "real (the language's)"]);
				const actual = await play(steps, make(), true);
				expect(actual.error).toBe(null);
				expect(actual.observed).toEqual(plain.observed);
				expect(actual.final).toEqual(plain.final);
			});
		}
	}

	it("mocked before load by assignment, restored through the global Date while up: sinon stubs it at once, as in plain JS", async () => {
		const steps = ["C", "L1", "U", "T", "O", "V", "O", "S1", "O"];
		const make = () => {
			const first = LIBRARIES["assignment, restored through the global binding"]();
			let stub;
			return {
				C: first.change,
				U: first.undo,
				T: () => {
					stub = sinon.stub(globalThis.Date, "now").returns(OTHER);
				},
				V: () => stub.restore()
			};
		};
		const plain = await play(steps, make(), false);
		restoreNatives();
		expect(plain.observed).toEqual(["other", "real (the language's)", "real (the language's)"]);
		const actual = await play(steps, make(), true);
		expect(actual.error).toBe(null);
		expect(actual.observed).toEqual(plain.observed);
		expect(actual.final).toEqual(plain.final);
	});
});
