/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-cycles.test.vitest.mjs
 *	@Date: 2026-12-01T16:55:30-08:00 (1796172930)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T17:41:19-08:00 (1796175679)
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
 * @module tests/vitests/suites/builtins/constructor-statics-cycles
 */

import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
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
 * Run a module script in a fresh Node process, with `sinon`, `mock` (node:test), `NOW`, `FAKE`, `clock()`, `imp()`,
 * `load()` and `down(api)` in scope, and parse the JSON it prints. `load()` imports slothlet first if `imp()` has not.
 * With `withSlothlet` false, `imp()`, `load()` and `down()` do nothing and slothlet is never imported.
 * @param {string} body - The script; it returns the answers.
 * @param {boolean} withSlothlet - False for the plain twin.
 * @returns {*} What it printed.
 */
function fresh(body, withSlothlet) {
	const code = `
		import sinon from "sinon";
		import { mock } from "node:test";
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
		afterEach(() => {
			globalThis.Date = NATIVE_DATE;
			Object.defineProperty(NATIVE_DATE, "now", NOW);
		});

		const load = async () => (mode === "plain" ? null : slothlet({ base: FIXTURE, mode, silent: true }));
		const down = async (api) => {
			if (api !== null) await api.shutdown();
		};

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

	afterEach(() => {
		globalThis.Date = NATIVE_DATE;
		Object.defineProperty(NATIVE_DATE, "now", NOW);
		delete NATIVE_DATE.zone;
		delete NATIVE_DATE[TAG];
	});

	const load = async () => (mode === "plain" ? null : slothlet({ base: FIXTURE, mode, silent: true }));
	const down = async (api) => {
		if (api !== null) await api.shutdown();
	};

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

	it("a revoked Proxy as a mock is not the language's: its restore while up shows at once", async () => {
		const { proxy, revoke } = Proxy.revocable(function now() {}, {});
		revoke();
		Date.now = proxy;
		const api = await load();
		Date.now = NOW.value;
		const observed = [isLanguagesNow(Date.now), clock()];
		await down(api);
		observed.push(isLanguagesNow(NATIVE_DATE.now));
		expect(observed).toEqual([true, "real", true]);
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
	afterEach(() => {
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
		afterEach(() => {
			globalThis.Date = NATIVE_DATE;
			Object.defineProperty(NATIVE_DATE, "now", NOW);
		});

		const load = async () => (mode === "plain" ? null : slothlet({ base: FIXTURE, mode, silent: true }));
		const down = async (api) => {
			if (api !== null) await api.shutdown();
		};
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

		it("after the shutdown, through the global Date it reads again: the mock it held, as a data property", async () => {
			Date.now = () => FAKE;
			const api = await load();
			const saved = Object.getOwnPropertyDescriptor(Date, "now");
			await down(api);
			Object.defineProperty(Date, "now", saved);
			const observed = [tryClock(), tryClock(), shape()];
			expect(observed).toEqual(["fake", "fake", { writable: true, enumerable: false, configurable: true, value: "function" }]);
		});

		it("after the shutdown, then assigned the language's own: the language's Date.now, as a data property", async () => {
			Date.now = () => FAKE;
			const api = await load();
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
			Object.defineProperty(D, "now", Object.getOwnPropertyDescriptor(Date, "now"));
			const observed = [tryClock(), D.now() === FAKE];
			await down(api);
			observed.push(tryClock(), shape());
			expect(observed).toEqual(["fake", true, "fake", { writable: true, enumerable: false, configurable: true, value: "function" }]);
		});
	}
);
