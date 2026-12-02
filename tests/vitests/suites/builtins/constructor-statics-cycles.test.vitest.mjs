/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-cycles.test.vitest.mjs
 *	@Date: 2026-12-01T16:55:30-08:00 (1796172930)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T01:21:39-08:00 (1796203299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A swapped constructor's statics across cycles: a change made on the wrapper while an instance is up
 * lasts only until the last shutdown, a mock made before slothlet is imported is seen as a mock, a restore defined
 * through the global binding reaches the language's constructor, and a frozen wrapper's forwarded static refuses a
 * strict assignment with the language's error.
 *
 * @description
 * Every case runs the same steps twice: once with no slothlet (the plain twin, where loading and shutting down do
 * nothing) and once with instances, and the answers are compared.
 *
 * - The first block is the common `beforeEach` / `afterEach` order over several tests: the instance loads, the test
 *   assigns a fake `Date.now`, the instance shuts down, and the restore assigns the saved value to the global `Date`
 *   it reads again. No hook here resets the language's `Date.now`, so a fake left behind by one test shows in the next.
 * - The second block mocks `Date.now` in a fresh process before slothlet is imported, restores it while an instance is
 *   up, and stubs it again with sinon in the next cycle.
 * - The third block assigns a fake before an instance loads and restores the saved descriptor through the global
 *   `Date` while it is up.
 * - The fourth block freezes the wrapper over a static mocked before load, in a fresh process (a freeze can't be undone).
 * - The fifth block mocks a static before load with another realm's `Date.now`, which the source-text check takes for
 *   the language's own.
 * - The sixth block defines over a forwarded static while an instance is up (a saved descriptor holding another mock,
 *   the language's own, and one saved while up) and follows it to the language's `Date` at the last shutdown.
 * - The seventh block copies a forwarder onto the language's `Date`, seals or freezes it, and reads and assigns there,
 *   in a fresh process.
 * - The eighth block spies on a static mocked before load while an instance is up (`vi.spyOn`, which defines an
 *   accessor over the forwarder and keeps its setter), restores the spy after the shutdown, and assigns or stubs the
 *   static then, in a fresh process. Two of its tests copy the spy's accessor onto the language's `Date` after the
 *   shutdown: an assignment there must repair the copy into the data property it stands for, and a next cycle must
 *   take it back the same way, so an assignment made while that cycle is up shows.
 * - The ninth block takes the forwarder's setter off slothlet's constructor and defines it on the language's `Date`
 *   with a getter of its own, in a fresh process (plain JS has no twin: a spy over a data property is a data property
 *   there, so nothing holds the forwarder's setter on its own). The first assignment must put the recorded data
 *   property back in its place, and a frozen `Date` must refuse it.
 * - The tenth block defines an accessor over a forwarded static while an instance is up and reads it after the last
 *   shutdown, in a fresh process: one holding neither the forwarder's getter nor its setter is carried like a data
 *   definition, and one defined with a getter only takes the forwarder's setter and is not carried, as a spy's is
 *   not.
 * @module tests/vitests/suites/builtins/constructor-statics-cycles
 */

import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import sinon from "sinon";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll", "base");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const ENTRY = pathToFileURL(path.join(ROOT, "index.mjs")).href;

const NATIVE_DATE = globalThis.Date;
const NOW = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
// Read while no instance is up: the language's own `Function.prototype.toString`.
const toSource = Function.prototype.toString;
const FAKE = 42;

/**
 * Whether a function is the language's own `Date.now`.
 * @param {*} fn - The value.
 * @returns {boolean} True when it is.
 */
const isLanguagesNow = (fn) => fn === NOW.value && toSource.call(fn) === "function now() { [native code] }";

/**
 * What `Date.now()` answers: the fake, or the clock.
 * @returns {string} `"fake"` or `"real"`.
 */
const clock = () => (Date.now() === FAKE ? "fake" : "real");

/** Instances a test in the in-process blocks loaded and has not shut down; its `afterEach` shuts them down first. */
const up = [];
const loadAs = async (mode) => {
	if (mode === "plain") return null;
	const api = await slothlet({ base: FIXTURE, mode, silent: true });
	up.push(api);
	return api;
};
const downAs = async (api) => {
	if (api === null) return;
	up.splice(up.indexOf(api), 1);
	await api.shutdown();
};
const downAll = async () => {
	for (const api of up.splice(0)) await api.shutdown();
};

describe.each(["plain", "eager", "lazy"])(
	"builtins > Date.now assigned in a test, restored after the shutdown, over cycles > %s",
	(mode) => {
		let api = null;
		let saved = null;

		beforeEach(async () => {
			if (mode !== "plain") api = await slothlet({ base: FIXTURE, mode, silent: true });
		});

		afterEach(async () => {
			if (api !== null) {
				await api.shutdown();
				api = null;
			}
			// The restore reads the global `Date` again: the language's, once the instance is down.
			if (saved !== null) {
				Date.now = saved;
				saved = null;
			}
		});

		for (let cycle = 1; cycle <= 3; cycle++) {
			it(`cycle ${cycle}: the language's Date.now before the change, the fake after it`, () => {
				if (mode !== "plain") expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
				expect(isLanguagesNow(Date.now)).toBe(true);
				saved = Date.now;
				Date.now = () => FAKE;
				expect(clock()).toBe("fake");
			});
		}

		it("after the cycles, the language's Date.now is its own and answers the clock", () => {
			expect(isLanguagesNow(NATIVE_DATE.now)).toBe(true);
			expect(isLanguagesNow(Date.now)).toBe(true);
			expect(clock()).toBe("real");
		});
	}
);

/**
 * Run a module script in a fresh Node process, with `sinon`, `mock` (node:test), `spyOn` (@vitest/spy), `NOW`, `FAKE`,
 * `clock()`, `imp()`, `load()` and `down(api)` in scope, and parse the JSON it prints. `load()` imports slothlet first
 * if `imp()` has not.
 * With `withSlothlet` false, `imp()`, `load()` and `down()` do nothing and slothlet is never imported.
 * @param {string} body - The script; it returns the answers.
 * @param {boolean} withSlothlet - False for the plain twin.
 * @returns {*} What it printed.
 */
function fresh(body, withSlothlet) {
	const code = `
		import sinon from "sinon";
		import { mock } from "node:test";
		import { spyOn } from "@vitest/spy";
		const NATIVE_DATE = globalThis.Date;
		const NOW = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
		const FAKE = ${FAKE};
		const clock = () => { const n = Date.now(); return n === FAKE ? "fake" : n === 7 ? "other" : "real"; };
		const WITH = ${withSlothlet};
		let slothlet = null;
		const imp = async () => {
			if (WITH && slothlet === null) slothlet = (await import(${JSON.stringify(ENTRY)})).default;
		};
		const load = async () => {
			if (!WITH) return null;
			await imp();
			const api = await slothlet({ base: ${JSON.stringify(FIXTURE)}, silent: true });
			if (globalThis[Symbol.for("cldmv.slothlet.builtins")].isWrapper(globalThis.Date) !== true) throw new Error("Date is not swapped");
			return api;
		};
		const down = async (api) => { if (api !== null) await api.shutdown(); };
		const out = await (async () => { ${body} })();
		process.stdout.write(JSON.stringify(out));
	`;
	return JSON.parse(
		execFileSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", code], { cwd: ROOT, encoding: "utf8" })
	);
}

describe("builtins > Date.now mocked before slothlet is imported", () => {
	/** Each mock, made before slothlet is imported, with its restore. */
	const MOCKS = {
		"sinon.stub": `const s = sinon.stub(Date, "now").returns(FAKE); const undo = () => s.restore();`,
		"node:test mock.method": `const m = mock.method(Date, "now", () => FAKE); const undo = () => m.mock.restore();`,
		"an assignment, restored on the language's Date": `const D = Date; const o = D.now; D.now = () => FAKE; const undo = () => { D.now = o; };`,
		"an assignment, restored through the global Date": `const o = Date.now; Date.now = () => FAKE; const undo = () => { Date.now = o; };`
	};

	for (const [name, mockCode] of Object.entries(MOCKS)) {
		it(`${name}: restored while up shows at once, and sinon stubs it in the next cycle, as in plain JS`, () => {
			const body = `
				${mockCode}
				const out = {};
				let api = await load();
				out.during = clock();
				undo();
				out.afterRestore = clock();
				out.restoredIsLanguages = Date.now === NOW.value;
				await down(api);
				api = await load();
				out.nextDescriptor = Object.keys(Object.getOwnPropertyDescriptor(Date, "now")).sort().join(",");
				const stub = sinon.stub(Date, "now").returns(7);
				out.nextStub = clock();
				stub.restore();
				out.afterNextStub = clock();
				await down(api);
				out.final = { nativeNow: NATIVE_DATE.now === NOW.value, dateIsLanguages: globalThis.Date === NATIVE_DATE, clock: clock() };
				return out;
			`;
			const plain = fresh(body, false);
			expect(plain).toEqual({
				during: "fake",
				afterRestore: "real",
				restoredIsLanguages: true,
				nextDescriptor: "configurable,enumerable,value,writable",
				nextStub: "other",
				afterNextStub: "real",
				final: { nativeNow: true, dateIsLanguages: true, clock: "real" }
			});
			expect(fresh(body, true)).toEqual(plain);
		});
	}
});

describe.each(["plain", "eager", "lazy"])(
	"builtins > Date.now assigned before load, its descriptor defined back through the global Date while up > %s",
	(mode) => {
		afterEach(async () => {
			await downAll();
			globalThis.Date = NATIVE_DATE;
			Object.defineProperty(NATIVE_DATE, "now", NOW);
		});

		const load = () => loadAs(mode);
		const down = downAs;

		it("the language's Date.now is back at once, after the shutdown and in the next cycle", async () => {
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			Date.now = () => FAKE;
			const api = await load();
			const observed = [clock()];
			Object.defineProperty(Date, "now", saved);
			observed.push(clock(), isLanguagesNow(Date.now));
			await down(api);
			observed.push(clock(), isLanguagesNow(NATIVE_DATE.now));
			const next = await load();
			observed.push(clock(), isLanguagesNow(Date.now));
			await down(next);
			observed.push(isLanguagesNow(NATIVE_DATE.now));
			expect(observed).toEqual(["fake", "real", true, "real", true, "real", true, true]);
		});
	}
);

describe("builtins > a frozen wrapper over a static mocked before load", () => {
	// A freeze can't be undone, so each run is a fresh process. slothlet is imported before the mock, so the mock is
	// one made before load, not before the import.
	const body = `
		await imp();
		Date.now = () => FAKE;
		const api = await load();
		Object.freeze(Date);
		const out = {};
		try {
			Date.now = () => 1;
			out.strict = "assigned";
		} catch (error) {
			out.strict = error.constructor.name + ": " + error.message;
		}
		out.kept = clock();
		out.sloppy = (() => {
			try {
				return Function("D", "f", "D.now = f; return D.now === f;")(Date, () => 1);
			} catch (error) {
				return error.constructor.name;
			}
		})();
		out.reflectSet = (() => {
			try {
				return Reflect.set(Date, "now", () => 1);
			} catch (error) {
				return error.constructor.name;
			}
		})();
		await down(api);
		out.final = { frozen: Object.isFrozen(NATIVE_DATE), clock: clock() };
		return out;
	`;

	it("refuses a strict assignment with the language's TypeError, and keeps the mock, as in plain JS", () => {
		const plain = fresh(body, false);
		expect(plain.strict).toBe("TypeError: Cannot assign to read only property 'now' of function 'function Date() { [native code] }'");
		const actual = fresh(body, true);
		expect(actual.strict).toBe(plain.strict);
		expect(actual.kept).toBe(plain.kept);
		expect(actual.final).toEqual(plain.final);
	});

	it("a sloppy assignment and Reflect.set throw rather than fail quietly (BUILTINS.md, a forwarded static on a frozen constructor)", () => {
		expect(fresh(body, false)).toMatchObject({ sloppy: false, reflectSet: false });
		expect(fresh(body, true)).toMatchObject({ sloppy: "TypeError", reflectSet: "TypeError" });
	});
});

describe.each(["plain", "eager", "lazy"])("builtins > statics that are not the language's own, as the wrappers go on > %s", (mode) => {
	const TAG = Symbol.for("constructor-statics-cycles.tag");

	afterEach(async () => {
		await downAll();
		globalThis.Date = NATIVE_DATE;
		Object.defineProperty(NATIVE_DATE, "now", NOW);
		delete NATIVE_DATE.zone;
		delete NATIVE_DATE[TAG];
	});

	const load = () => loadAs(mode);
	const down = downAs;

	it("a string and a symbol-keyed function added before load answer, and an assignment to them reaches the language's Date", async () => {
		const tag = () => "tag";
		NATIVE_DATE.zone = "UTC";
		NATIVE_DATE[TAG] = tag;
		const api = await load();
		const during = [Date.zone, Date[TAG] === tag];
		Date.zone = "PST";
		Date[TAG] = null;
		const native = [NATIVE_DATE.zone, NATIVE_DATE[TAG]];
		await down(api);
		expect({ during, native }).toEqual({ during: ["UTC", true], native: ["PST", null] });
	});

	// Another realm's native passes the source-text check (`function now() { [native code] }`) where the identity of the
	// language's own would fail it, so this is the mock the source-text check takes for the language's own: copied, not
	// forwarded (its descriptor while up stays a data property, where an identity check would have forwarded it), and a
	// restore through the global Date while up changes only slothlet's constructor — the limit BUILTINS.md documents
	// ("What counts as the language's own is read from the function's source text").
	it("another realm's Date.now as a mock: copied, and its restore through the global Date while up stays off the language's Date", async () => {
		Date.now = vm.runInNewContext("Date.now");
		const api = await load();
		expect(Object.hasOwn(Object.getOwnPropertyDescriptor(Date, "now"), "get")).toBe(false);
		Date.now = NOW.value;
		const observed = [isLanguagesNow(Date.now), clock()];
		await down(api);
		observed.push(isLanguagesNow(NATIVE_DATE.now), clock());
		expect(observed).toEqual([true, "real", mode === "plain", "real"]);
	});

	it("the language's Date.now defined back while the language's own was deleted through a saved reference: the language's Date has it after the shutdown", async () => {
		const saved = Object.getOwnPropertyDescriptor(Date, "now");
		Date.now = () => FAKE;
		const api = await load();
		const D = NATIVE_DATE;
		delete D.now;
		const observed = [typeof Date.now];
		Object.defineProperty(Date, "now", saved);
		observed.push(clock());
		await down(api);
		observed.push(isLanguagesNow(NATIVE_DATE.now), clock());
		expect(observed).toEqual(["undefined", "real", true, "real"]);
	});
});

describe.each(["eager", "lazy"])("builtins > a forwarded static's own accessor > %s", (mode) => {
	afterEach(async () => {
		await downAll();
		globalThis.Date = NATIVE_DATE;
		Object.defineProperty(NATIVE_DATE, "now", NOW);
	});

	it("its setter, taken off and called after the key was defined over, writes the language's Date and leaves the definition", async () => {
		Date.now = () => FAKE;
		const api = await slothlet({ base: FIXTURE, mode, silent: true });
		try {
			const { set } = Object.getOwnPropertyDescriptor(Date, "now");
			expect(typeof set).toBe("function");
			const stub = () => 7;
			Object.defineProperty(Date, "now", { value: stub, writable: true, enumerable: false, configurable: true });
			set(NOW.value);
			expect(Date.now).toBe(stub);
			expect(isLanguagesNow(NATIVE_DATE.now)).toBe(true);
			delete Date.now;
			set(NOW.value);
			expect(Object.hasOwn(Date, "now")).toBe(false);
		} finally {
			await api.shutdown();
		}
		expect(isLanguagesNow(NATIVE_DATE.now)).toBe(true);
	});

	it("deleted from the wrapper while up: nothing is carried to the language's Date", async () => {
		Date.now = () => FAKE;
		const api = await slothlet({ base: FIXTURE, mode, silent: true });
		try {
			delete Date.now;
			expect(Object.hasOwn(Date, "now")).toBe(false);
		} finally {
			await api.shutdown();
		}
		expect(clock()).toBe("fake");
	});
});

describe.each(["plain", "eager", "lazy"])(
	"builtins > a descriptor of a static mocked before load, read while up, defined on the language's Date > %s",
	(mode) => {
		afterEach(async () => {
			await downAll();
			globalThis.Date = NATIVE_DATE;
			Object.defineProperty(NATIVE_DATE, "now", NOW);
		});

		const load = () => loadAs(mode);
		const down = downAs;
		const tryClock = () => {
			try {
				return clock();
			} catch (error) {
				return error.constructor.name;
			}
		};
		const shape = () => {
			const { value, ...rest } = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
			return { ...rest, value: typeof value };
		};
		// The wrappers are up (in lazy mode an instance left up by a failing test of an earlier block can leave the
		// binding unswapped, and the test would then pass without exercising the forwarder at all).
		const expectSwapped = () => {
			if (mode !== "plain") expect(globalThis[Symbol.for("cldmv.slothlet.builtins")].isWrapper(globalThis.Date)).toBe(true);
		};

		it("after the shutdown, through the global Date it reads again: the mock it held, as a data property", async () => {
			Date.now = () => FAKE;
			const api = await load();
			expectSwapped();
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			Object.defineProperty(Date, "now", saved);
			const observed = [tryClock(), tryClock(), shape()];
			expect(observed).toEqual(["fake", "fake", { writable: true, enumerable: false, configurable: true, value: "function" }]);
		});

		it("after the shutdown, then assigned the language's own: the language's Date.now, as a data property", async () => {
			Date.now = () => FAKE;
			const api = await load();
			expectSwapped();
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			Object.defineProperty(Date, "now", saved);
			let assigned;
			try {
				Date.now = NOW.value;
				assigned = "assigned";
			} catch (error) {
				assigned = error.constructor.name;
			}
			expect([assigned, tryClock(), isLanguagesNow(NATIVE_DATE.now), shape()]).toEqual([
				"assigned",
				"real",
				true,
				{ writable: true, enumerable: false, configurable: true, value: "function" }
			]);
		});

		it("while up, through a reference to the language's Date: the mock it held, read through the global Date too", async () => {
			const D = NATIVE_DATE;
			Date.now = () => FAKE;
			const api = await load();
			expectSwapped();
			Object.defineProperty(D, "now", Object.getOwnPropertyDescriptor(Date, "now"));
			const observed = [tryClock(), D.now() === FAKE];
			await down(api);
			observed.push(tryClock(), shape());
			expect(observed).toEqual(["fake", true, "fake", { writable: true, enumerable: false, configurable: true, value: "function" }]);
		});
	}
);

describe.each(["plain", "eager", "lazy"])(
	"builtins > definitions over a static mocked before load, carried to the language's Date > %s",
	(mode) => {
		const FIXED = 9;
		const OTHER = 7;
		const load = () => loadAs(mode);
		const down = downAs;
		// The wrappers are up (in lazy mode an instance left up by a failing test of an earlier block can leave the
		// binding unswapped, and the test would then pass without exercising the carry at all).
		const expectSwapped = () => {
			if (mode !== "plain") expect(globalThis[Symbol.for("cldmv.slothlet.builtins")].isWrapper(globalThis.Date)).toBe(true);
		};
		/** What a `now` answers: the fixed clock, the fake, the other stub, or the clock. */
		const read = (D = Date) => {
			const n = D.now();
			return n === FAKE ? "fake" : n === OTHER ? "other" : n === FIXED ? "fixed" : "real";
		};

		afterEach(async () => {
			await downAll();
			sinon.restore();
			globalThis.Date = NATIVE_DATE;
			Object.defineProperty(NATIVE_DATE, "now", NOW);
		});

		it("a saved descriptor holding another mock, defined back through the global Date while up: that mock after the shutdown", async () => {
			Date.now = () => FIXED;
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			Object.defineProperty(Date, "now", { value: () => FAKE, writable: true, enumerable: false, configurable: true });
			const api = await load();
			expectSwapped();
			const observed = [read()];
			Object.defineProperty(Date, "now", saved);
			observed.push(read());
			await down(api);
			observed.push(read(), read(NATIVE_DATE));
			expect(observed).toEqual(["fake", "fixed", "fixed", "fixed"]);
		});

		it("the language's own defined back while up, then stubbed on the language's Date through a reference: the stub stays after the shutdown", async () => {
			const D = NATIVE_DATE;
			Date.now = () => FAKE;
			const api = await load();
			Object.defineProperty(Date, "now", { value: NOW.value, writable: true, enumerable: false, configurable: true });
			const stub = sinon.stub(D, "now").returns(OTHER);
			await down(api);
			const beforeRestore = read();
			stub.restore();
			const afterRestore = read();
			expect(beforeRestore).toBe("other");
			// Plain JS ends with the language's clock. With slothlet the restore defined through the global Date reached the
			// language's Date only at the shutdown, after sinon saved the mock it replaced, so its restore brings the mock
			// back (BUILTINS.md, "Mocks and fake timers").
			expect(afterRestore).toBe(mode === "plain" ? "real" : "fake");
		});

		it("a descriptor saved while up, the language's own defined over it, and the saved one defined back after the shutdown: the outer mock", async () => {
			Date.now = () => FAKE;
			const api = await load();
			expectSwapped();
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			Object.defineProperty(Date, "now", { value: NOW.value, writable: true, enumerable: false, configurable: true });
			const observed = [read()];
			await down(api);
			observed.push(read());
			Object.defineProperty(Date, "now", saved);
			observed.push(read(), read());
			expect(observed).toEqual(["real", "real", "fake", "fake"]);
		});
	}
);

describe("builtins > a spy on a static mocked before load, restored after the shutdown", () => {
	// Each run is a fresh process: the mock is made before slothlet is imported (a setup file), the spy while an
	// instance is up, and the spy's restore after the shutdown, the order vitest's own hooks and `restoreMocks` run in.
	// `vi.spyOn` defines an accessor over the forwarder — a getter of its own, the forwarder's setter kept — so what
	// becomes of it at the last shutdown decides whether the language's `Date` can still be assigned or stubbed.
	const bodyOf = (steps) => `
		const OTHER = 7, FIXED = 9;
		const read = () => {
			try {
				const n = Date.now();
				return n === FAKE ? "fake" : n === OTHER ? "other" : n === FIXED ? "fixed" : "real";
			} catch (error) {
				return error.constructor.name;
			}
		};
		${steps}
	`;

	it("the spy's restore after the shutdown, then an assignment and the outer mock's restore: as in plain JS", () => {
		const body = bodyOf(`
			const orig = Date.now;
			Date.now = () => FAKE;
			const api = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			const out = { during: read() };
			await down(api);
			spy.mockRestore();
			out.afterSpyRestore = read();
			try { Date.now = () => FIXED; out.assign = read(); } catch (error) { out.assign = error.constructor.name; }
			try { Date.now = orig; out.finalAssign = read(); } catch (error) { out.finalAssign = error.constructor.name; }
			out.final = { nativeIsLanguages: NATIVE_DATE.now === NOW.value };
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			during: "other",
			afterSpyRestore: "fake",
			assign: "fixed",
			finalAssign: "real",
			final: { nativeIsLanguages: true }
		});
		expect(fresh(body, true)).toEqual(plain);
	});

	it("a fixed clock from setup, never restored, the spy restored after the shutdown: the clock stays, as a data property", () => {
		const body = bodyOf(`
			Date.now = () => FIXED;
			const api = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			await down(api);
			spy.mockRestore();
			const out = { afterSpyRestore: read() };
			const next = await load();
			out.nextCycle = read();
			await down(next);
			out.final = { clock: read(), shape: Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",") };
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			afterSpyRestore: "fixed",
			nextCycle: "fixed",
			final: { clock: "fixed", shape: "configurable,enumerable,value,writable" }
		});
		expect(fresh(body, true)).toEqual(plain);
	});

	it("with no instance up afterwards, sinon stubs the static and an assignment lands: as in plain JS", () => {
		const body = bodyOf(`
			Date.now = () => FIXED;
			const api = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			await down(api);
			spy.mockRestore();
			const out = { afterSpyRestore: read() };
			const stub = sinon.stub(Date, "now").returns(FAKE);
			out.sinonStub = read();
			stub.restore();
			out.afterSinonRestore = read();
			const o = Date.now;
			Date.now = () => FAKE;
			out.assigned = read();
			Date.now = o;
			out.final = read();
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			afterSpyRestore: "fixed",
			sinonStub: "fake",
			afterSinonRestore: "fixed",
			assigned: "fake",
			final: "fixed"
		});
		expect(fresh(body, true)).toEqual(plain);
	});

	it("two instances, the spy restored after both shut down, then the outer mock's restore: as in plain JS", () => {
		const body = bodyOf(`
			const orig = Date.now;
			Date.now = () => FAKE;
			const a = await load();
			const b = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			await down(a);
			await down(b);
			spy.mockRestore();
			const out = { afterSpyRestore: read() };
			try { Date.now = orig; out.assigned = read(); } catch (error) { out.assigned = error.constructor.name; }
			out.final = { nativeIsLanguages: NATIVE_DATE.now === NOW.value };
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({ afterSpyRestore: "fake", assigned: "real", final: { nativeIsLanguages: true } });
		expect(fresh(body, true)).toEqual(plain);
	});

	it("the spy's accessor copied onto the language's Date, then an assignment: the assignment repairs it, as in plain JS", () => {
		// A spy's accessor holds the forwarder's setter. Copied onto the language's `Date` after the shutdown (a saved
		// descriptor defined back), an assignment through it must put the recorded data property back in its place:
		// the setter would otherwise write through itself (BUILTINS.md).
		const body = bodyOf(`
			const orig = Date.now;
			Date.now = () => FAKE;
			const api = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			const spied = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			const out = { afterShutdown: read() };
			Object.defineProperty(Date, "now", spied);
			out.afterDefine = read();
			try { Date.now = () => FIXED; out.assign = read(); } catch (error) { out.assign = error.constructor.name; }
			spy.mockRestore();
			out.afterSpyRestore = read();
			try { Date.now = orig; out.finalAssign = read(); } catch (error) { out.finalAssign = error.constructor.name; }
			out.final = { nativeIsLanguages: NATIVE_DATE.now === NOW.value, shape: Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",") };
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			afterShutdown: "other",
			afterDefine: "other",
			assign: "fixed",
			afterSpyRestore: "fake",
			finalAssign: "real",
			final: { nativeIsLanguages: true, shape: "configurable,enumerable,value,writable" }
		});
		expect(fresh(body, true)).toEqual({
			// The spy is not reached after the last shutdown (the table above): the pre-load mock answers. The spy's
			// restore defines the forwarder accessor back, which answers the value the assignment recorded.
			afterShutdown: "fake",
			afterDefine: "other",
			assign: "fixed",
			afterSpyRestore: "fixed",
			finalAssign: "real",
			final: { nativeIsLanguages: true, shape: "configurable,enumerable,value,writable" }
		});
	});

	it("the spy's accessor copied onto the language's Date, then a next cycle: an assignment while up shows, as in plain JS", () => {
		const body = bodyOf(`
			const orig = Date.now;
			Date.now = () => FAKE;
			const api = await load();
			const spy = spyOn(Date, "now").mockReturnValue(OTHER);
			const spied = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			Object.defineProperty(Date, "now", spied);
			const out = { afterDefine: read() };
			const next = await load();
			out.next = read();
			try { Date.now = () => FIXED; out.assignUp = read(); } catch (error) { out.assignUp = error.constructor.name; }
			await down(next);
			out.after = read();
			spy.mockRestore();
			out.afterSpyRestore = read();
			try { Date.now = orig; out.finalAssign = read(); } catch (error) { out.finalAssign = error.constructor.name; }
			out.final = { nativeIsLanguages: NATIVE_DATE.now === NOW.value };
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			afterDefine: "other",
			next: "other",
			assignUp: "fixed",
			after: "fixed",
			afterSpyRestore: "fake",
			finalAssign: "real",
			final: { nativeIsLanguages: true }
		});
		expect(fresh(body, true)).toEqual({
			afterDefine: "other",
			// A copy of the forwarder on the language's `Date` answers what it stands for: the copies the next cycle
			// takes put the recorded value back in its place, so the spy's getter does not answer there.
			next: "fake",
			assignUp: "fixed",
			after: "fixed",
			// The spy's restore puts what it replaced back (on the wrapper it read, now off), and the assignment's
			// value stays.
			afterSpyRestore: "fixed",
			finalAssign: "real",
			final: { nativeIsLanguages: true }
		});
	});
});

describe("builtins > a forwarder copied onto the language's Date, which is then sealed or frozen", () => {
	// A seal or freeze can't be undone, so each run is a fresh process.
	const body = (close) => `
		await imp();
		Date.now = () => FAKE;
		const api = await load();
		const saved = Object.getOwnPropertyDescriptor(Date, "now");
		await down(api);
		Object.defineProperty(Date, "now", saved);
		Object[${JSON.stringify(close)}](Date);
		const out = { read: clock() };
		try {
			Date.now = () => 7;
			out.assign = clock();
		} catch (error) {
			out.assign = error.constructor.name + ": " + error.message;
		}
		out.read2 = clock();
		return out;
	`;

	for (const close of ["seal", "freeze"]) {
		it(`${close}: reads and assignments answer as on the data property it stood for, as in plain JS`, () => {
			const plain = fresh(body(close), false);
			expect(plain.read).toBe("fake");
			expect(fresh(body(close), true)).toEqual(plain);
		});
	}
});

describe("builtins > the forwarder's setter copied onto the language's Date with a getter of its own", () => {
	// Plain JS has no twin for this: a spy over a data property is a data property there, so nothing holds the
	// forwarder's setter on its own. The pair's setter taken off slothlet's constructor and defined on the language's
	// `Date` with a getter of its own (a library copying `{ get, set }` onto it) must repair at the first assignment:
	// the setter would otherwise write through itself (BUILTINS.md). Each run is a fresh process: the freeze can't be
	// undone.
	const bodyOf = (steps) => `
		const OTHER = 7, FIXED = 9;
		const read = () => {
			try {
				const n = Date.now();
				return n === FAKE ? "fake" : n === OTHER ? "other" : n === FIXED ? "fixed" : "real";
			} catch (error) {
				return error.constructor.name;
			}
		};
		${steps}
	`;

	it("an assignment puts the recorded data property back in its place, and a frozen Date refuses it", () => {
		const body = bodyOf(`
			Date.now = () => FAKE;
			const api = await load();
			const pair = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			const out = { hasSetter: pair.set !== undefined };
			Object.defineProperty(Date, "now", { get: () => () => OTHER, set: pair.set, configurable: true });
			out.read = read();
			try { Date.now = () => FIXED; out.assign = read(); } catch (error) { out.assign = error.constructor.name; }
			out.shape = Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",");
			Object.defineProperty(Date, "now", { get: () => () => OTHER, set: pair.set, configurable: true });
			Object.freeze(Date);
			try { Date.now = () => 9; out.frozenAssign = read(); } catch (error) { out.frozenAssign = error.constructor.name + ": " + error.message; }
			out.frozenShape = Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",");
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain.hasSetter).toBe(false);
		const withSlothlet = fresh(body, true);
		expect(withSlothlet.hasSetter).toBe(true);
		expect(withSlothlet.read).toBe("other");
		expect(withSlothlet.assign).toBe("fixed");
		expect(withSlothlet.shape).toBe("configurable,enumerable,value,writable");
		expect(withSlothlet.frozenAssign).toMatch(/^TypeError: Cannot assign to read only property 'now'/);
		expect(withSlothlet.frozenShape).toBe("configurable,enumerable,get,set");
	});
});

describe("builtins > an accessor holding neither half of the forwarder, defined over it while up", () => {
	// An accessor defined over a forwarded static while an instance is up that holds neither the forwarder's getter
	// nor its setter is carried to the language's `Date` at the last shutdown, as a data definition is: it reads and
	// writes nothing through the forwarder, so carrying it cannot make the forwarder write through itself
	// (BUILTINS.md). Plain JS reads the accessor after the shutdown, and so must slothlet. An accessor defined with a
	// getter only is not one of these: `defineProperty` takes the `set` it leaves out from the property it replaces,
	// so it holds the forwarder's setter, as a spy's accessor does, and stays. Each run is a fresh process.
	const bodyOf = (steps) => `
		const OTHER = 7, FIXED = 9;
		const read = () => {
			try {
				const n = Date.now();
				return n === FAKE ? "fake" : n === OTHER ? "other" : n === FIXED ? "fixed" : "real";
			} catch (error) {
				return error.constructor.name;
			}
		};
		${steps}
	`;

	it("the accessor answers after the shutdown, and the saved forwarder defined back repairs, as in plain JS", () => {
		const body = bodyOf(`
			Date.now = () => FAKE;
			const api = await load();
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			Object.defineProperty(Date, "now", { get: () => () => OTHER, set: () => {}, configurable: true });
			const out = { during: read() };
			await down(api);
			out.afterShutdown = read();
			Object.defineProperty(Date, "now", saved);
			out.afterRestore = read();
			try { Date.now = () => FIXED; out.assign = read(); } catch (error) { out.assign = error.constructor.name; }
			out.shape = Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",");
			return out;
		`);
		const plain = fresh(body, false);
		expect(plain).toEqual({
			during: "other",
			afterShutdown: "other",
			afterRestore: "fake",
			assign: "fixed",
			shape: "configurable,enumerable,value,writable"
		});
		expect(fresh(body, true)).toEqual(plain);
	});

	it("a getter-only accessor takes the forwarder's setter and is not carried, as a spy's is not", () => {
		const body = bodyOf(`
			Date.now = () => FAKE;
			const api = await load();
			Object.defineProperty(Date, "now", { get: () => () => OTHER, configurable: true });
			const out = { during: read() };
			await down(api);
			out.afterShutdown = read();
			out.nativeShape = Object.keys(Object.getOwnPropertyDescriptor(NATIVE_DATE, "now")).sort().join(",");
			return out;
		`);
		const plain = fresh(body, false);
		// In plain JS the accessor took no setter (the property it replaced is a data property), so it answers after
		// the shutdown. Under slothlet it took the forwarder's setter, so it is not carried: the pre-load mock
		// answers, as it does under a spy's accessor.
		expect(plain).toEqual({ during: "other", afterShutdown: "other", nativeShape: "configurable,enumerable,get,set" });
		expect(fresh(body, true)).toEqual({ during: "other", afterShutdown: "fake", nativeShape: "configurable,enumerable,value,writable" });
	});
});
