/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-frozen.test.vitest.mjs
 *	@Date: 2026-12-06T22:02:43-08:00 (1796623363)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:06-08:00 (1798581066)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A value a node holds that was frozen before a `run()` answers frozen through the
 * run's view (#1166).
 *
 * @description
 * A frozen (or sealed) plain value a node holds — read through the view a run hands (`run.self()`'s
 * view, and a module's `self` inside a run) — must answer as the plain value does: `Object.isFrozen`
 * and `Object.isSealed` true, `Object.isExtensible` false, and the per-member descriptors carrying
 * the attributes the plain value has (a frozen member's `configurable: false`). The run hands such
 * a value as the run's own copy of it; the copy takes the closing the value stands in, so plain JS
 * reads — `isFrozen`, `isSealed`, the descriptors — agree on both sides of the view. Eager and
 * lazy, async and live.
 *
 * Fixture (written at run time): one module holding a frozen object, a sealed object, a frozen
 * array on a class's prototype, and an open object — the shape the issue names — plus probe leaves
 * reading each through the run's view and through `self` inside a run, writing through the view
 * (held to what the value's closing refuses), answering a value the host closes after the run
 * started, reading the frozen value after the run closes its view, and a value with its own
 * inspect hook keeping it through a closing.
 *
 * @module tests/vitests/suites/context/run-view-frozen
 */

import path from "node:path";
import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "run-view-frozen");
const BASE = path.join(ROOT, "api");

const CONFIGS = getMatrixConfigs({ hook: { enabled: true } });

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "frozen.mjs"),
		[
			"import { self } from '@cldmv/slothlet/runtime';",
			"import util from 'node:util';",
			"",
			"export const frozen = Object.freeze({ a: 1 });",
			"export const sealed = Object.seal({ b: 2 });",
			"export const open = { c: 3 };",
			"export const hooked = { d: 4 };",
			"hooked[Symbol.for('nodejs.util.inspect.custom')] = function inspectHooked() {",
			"\treturn 'hooked-content';",
			"};",
			"export const hookedOpen = { e: 5 };",
			"hookedOpen[Symbol.for('nodejs.util.inspect.custom')] = function inspectHookedOpen() {",
			"\treturn 'hooked-open-content';",
			"};",
			"export const getterHooked = { f: 6 };",
			"Object.defineProperty(getterHooked, Symbol.for('nodejs.util.inspect.custom'), {",
			"\tget() {",
			"\t\treturn 'getter-hooked-content';",
			"\t},",
			"\tenumerable: true,",
			"\tconfigurable: true",
			"});",
			"export const getterHookedOpen = { g: 7 };",
			"Object.defineProperty(getterHookedOpen, Symbol.for('nodejs.util.inspect.custom'), {",
			"\tget() {",
			"\t\treturn 'getter-hooked-open-content';",
			"\t},",
			"\tenumerable: true,",
			"\tconfigurable: true",
			"});",
			"export const keyFrozen = { a: 1 };",
			"keyFrozen[Symbol.for('plain')] = 'symbol-member';",
			"Object.freeze(keyFrozen);",
			"export const keySealed = { b: 2 };",
			"keySealed[Symbol.for('plain')] = 'symbol-member';",
			"Object.seal(keySealed);",
			"export const keyOpen = { c: 3 };",
			"keyOpen[Symbol.for('plain')] = 'symbol-member';",
			"export const runKeyFrozen = { g: 7 };",
			"runKeyFrozen[Symbol.for('plain')] = 'symbol-member';",
			"export const runKeySealed = { h: 8 };",
			"runKeySealed[Symbol.for('plain')] = 'symbol-member';",
			"export const runKeyOpen = { i: 9 };",
			"runKeyOpen[Symbol.for('plain')] = 'symbol-member';",
			"export class Klass {}",
			"Klass.prototype.list = Object.freeze([1, 2]);",
			"export const topSealed = { t: 10 };",
			"topSealed[Symbol.for('plain')] = 'symbol-member';",
			"/** The module's own closing, made through `self` at the top level, outside every run. */",
			"export function sealTopShape() {",
			"\tObject.seal(self.frozen.topSealed);",
			"\treturn true;",
			"}",
			"/** The top-sealed shape's rendering, read through `self` inside a run. */",
			"export function readTopShape() {",
			"\treturn util.inspect(self.frozen.topSealed);",
			"}",
			"/** Close a run-closed shape through `self`, by kind. */",
			"export function closeShape(kind) {",
			"\tconst value = kind === 'frozen' ? self.frozen.runKeyFrozen : kind === 'sealed' ? self.frozen.runKeySealed : self.frozen.runKeyOpen;",
			"\tif (kind === 'frozen') Object.freeze(value);",
			"\telse if (kind === 'sealed') Object.seal(value);",
			"\telse Object.preventExtensions(value);",
			"\treturn true;",
			"}",
			"/** Read a shape through `self`: its keys, its closings and its rendering. */",
			"export function readShape(which) {",
			"\tconst value = self.frozen[which];",
			"\treturn { keys: Reflect.ownKeys(value), extensible: Object.isExtensible(value), sealed: Object.isSealed(value), frozen: Object.isFrozen(value), inspect: util.inspect(value) };",
			"}",
			"",
			"/** Read each closed value through the view `run.self()` hands. */",
			"export function probeThroughRunView() {",
			"\treturn self.slothlet.context.run.self({}, (view) => ({",
			"\t\tobj: Object.isFrozen(view.frozen.frozen),",
			"\t\tobjExtensible: Object.isExtensible(view.frozen.frozen),",
			"\t\tobjDescriptor: Object.getOwnPropertyDescriptor(view.frozen.frozen, 'a'),",
			"\t\tsealed: Object.isSealed(view.frozen.sealed),",
			"\t\tarr: Object.isFrozen(view.frozen.Klass.prototype.list)",
			"\t}));",
			"}",
			"",
			"/** Read each closed value through `self` inside a run. */",
			"export function probeThroughSelfInRun() {",
			"\treturn self.slothlet.context.run({}, async () => ({",
			"\t\tobj: Object.isFrozen(self.frozen.frozen),",
			"\t\tobjExtensible: Object.isExtensible(self.frozen.frozen),",
			"\t\tobjDescriptor: Object.getOwnPropertyDescriptor(self.frozen.frozen, 'a'),",
			"\t\tsealed: Object.isSealed(self.frozen.sealed),",
			"\t\tarr: Object.isFrozen(self.frozen.Klass.prototype.list)",
			"\t}));",
			"}",
			"",
			"/** Write through the run's view: a frozen member, a sealed member, an add and a delete. */",
			"export function probeWritesThroughView() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tconst answers = { frozenWrite: 'taken', frozenReadBack: null, sealedWrite: 'taken', sealedReadBack: null, sealedAdd: 'taken', frozenDelete: 'taken', frozenStill: null, sealedStill: null };",
			"\t\ttry { view.frozen.frozen.a = 9; } catch (error) { answers.frozenWrite = error.constructor.name; }",
			"\t\tanswers.frozenReadBack = view.frozen.frozen.a;",
			"\t\ttry { view.frozen.sealed.b = 5; } catch (error) { answers.sealedWrite = error.constructor.name; }",
			"\t\tanswers.sealedReadBack = view.frozen.sealed.b;",
			"\t\ttry { view.frozen.sealed.c = 3; } catch (error) { answers.sealedAdd = error.constructor.name; }",
			"\t\ttry { delete view.frozen.frozen.a; } catch (error) { answers.frozenDelete = error.constructor.name; }",
			"\t\tanswers.frozenStill = Object.isFrozen(view.frozen.frozen);",
			"\t\tanswers.sealedStill = Object.isSealed(view.frozen.sealed);",
			"\t\treturn answers;",
			"\t});",
			"}",
			"",
			"/** Await a gate inside a run, then answer what the run's view holds and takes of the open value. */",
			"export function probeWhileHostCloses(gate) {",
			"\treturn self.slothlet.context.run.self({}, async (view) => {",
			"\t\tawait gate;",
			"\t\tlet write = 'taken';",
			"\t\ttry { view.frozen.open.c = 7; } catch (error) { write = error.constructor.name; }",
			"\t\treturn {",
			"\t\t\tsealed: Object.isSealed(view.frozen.open),",
			"\t\t\textensible: Object.isExtensible(view.frozen.open),",
			"\t\t\twrite,",
			"\t\t\treadBack: view.frozen.open.c",
			"\t\t};",
			"\t});",
			"}",
			"",
			"/** Close the view of the frozen value in the run, then answer how a read of it answers. */",
			"export function probeRunCloseThenRead() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tObject.preventExtensions(view.frozen.frozen);",
			"\t\treturn {",
			"\t\t\tfrozen: Object.isFrozen(view.frozen.frozen),",
			"\t\t\textensible: Object.isExtensible(view.frozen.frozen),",
			"\t\t\treadBack: view.frozen.frozen.a",
			"\t\t};",
			"\t});",
			"}",
			"",
			"/** The keys and the inspect read of each value through the run's view. */",
			"export function probeKeysAndInspect() {",
			"\treturn self.slothlet.context.run.self({}, (view) => ({",
			"\t\tfrozenKeys: Reflect.ownKeys(view.frozen.frozen),",
			"\t\tfrozenSymbols: Object.getOwnPropertySymbols(view.frozen.frozen),",
			"\t\tfrozenInspect: util.inspect(view.frozen.frozen),",
			"\t\tsealedKeys: Reflect.ownKeys(view.frozen.sealed),",
			"\t\tsealedInspect: util.inspect(view.frozen.sealed),",
			"\t\tarrKeys: Reflect.ownKeys(view.frozen.Klass.prototype.list),",
			"\t\tarrInspect: util.inspect(view.frozen.Klass.prototype.list)",
			"\t}));",
			"}",
			"",
			"/** The keys and the inspect read after the run closes the view of the frozen value. */",
			"export function probeKeysAndInspectAfterRunClose() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tObject.preventExtensions(view.frozen.frozen);",
			"\t\treturn { frozenKeys: Reflect.ownKeys(view.frozen.frozen), frozenInspect: util.inspect(view.frozen.frozen) };",
			"\t});",
			"}",
			"",
			"/** A value with its own inspect hook, closed by the instance, and one the run closes: the hook survives both. */",
			"export function probeHookSurvives() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tObject.preventExtensions(view.frozen.hookedOpen);",
			"\t\tconst sym = Symbol.for('nodejs.util.inspect.custom');",
			"\t\treturn {",
			"\t\t\tclosedKeys: Reflect.ownKeys(view.frozen.hooked),",
			"\t\t\tclosedSymbols: Object.getOwnPropertySymbols(view.frozen.hooked),",
			"\t\t\tclosedDescriptor: JSON.stringify(Object.getOwnPropertyDescriptor(view.frozen.hooked, sym)),",
			"\t\t\tclosedRead: view.frozen.hooked[sym](),",
			"\t\t\trunClosedKeys: Reflect.ownKeys(view.frozen.hookedOpen),",
			"\t\t\trunClosedSymbols: Object.getOwnPropertySymbols(view.frozen.hookedOpen),",
			"\t\t\trunClosedRead: view.frozen.hookedOpen[sym]()",
			"\t\t};",
			"\t});",
			"}",
			"",
			"",
			"/** A value whose own inspect hook is an accessor, closed by the instance and by the run: the getter runs. */",
			"export function probeAccessorHookSurvives() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tObject.preventExtensions(view.frozen.getterHookedOpen);",
			"\t\tconst sym = Symbol.for('nodejs.util.inspect.custom');",
			"\t\treturn {",
			"\t\t\tclosedKeys: Reflect.ownKeys(view.frozen.getterHooked),",
			"\t\t\tclosedSymbols: Object.getOwnPropertySymbols(view.frozen.getterHooked),",
			"\t\t\tclosedRead: view.frozen.getterHooked[sym],",
			"\t\t\trunClosedKeys: Reflect.ownKeys(view.frozen.getterHookedOpen),",
			"\t\t\trunClosedSymbols: Object.getOwnPropertySymbols(view.frozen.getterHookedOpen),",
			"\t\t\trunClosedRead: view.frozen.getterHookedOpen[sym]",
			"\t\t};",
			"\t});",
			"}",
			"",
			"/** The direct read of the inspect key and the array's inspect read, the instance's closing and the run's alike. */",
			"export function probeInspectReads() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			"\t\tconst sym = Symbol.for('nodejs.util.inspect.custom');",
			"\t\tconst answers = {",
			"\t\t\tarrInspect: util.inspect(view.frozen.Klass.prototype.list),",
			"\t\t\tfrozenKeyRead: view.frozen.frozen[sym],",
			"\t\t\tsealedKeyRead: view.frozen.sealed[sym],",
			"\t\t\tarrKeyRead: view.frozen.Klass.prototype.list[sym],",
			"\t\t\thookedKeyRead: view.frozen.getterHooked[sym]",
			"\t\t};",
			"\t\tObject.preventExtensions(view.frozen.frozen);",
			"\t\tObject.preventExtensions(view.frozen.sealed);",
			"\t\tObject.preventExtensions(view.frozen.Klass.prototype.list);",
			"\t\tObject.preventExtensions(view.frozen.getterHookedOpen);",
			"\t\tanswers.runFrozenKeyRead = view.frozen.frozen[sym];",
			"\t\tanswers.runSealedKeyRead = view.frozen.sealed[sym];",
			"\t\tanswers.runArrKeyRead = view.frozen.Klass.prototype.list[sym];",
			"\t\tanswers.runHookedKeyRead = view.frozen.getterHookedOpen[sym];",
			"\t\treturn answers;",
			"\t});",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("a value frozen before a run answers frozen through the run's view (#1166) — $name", ({ config }) => {
	/** @type {object|null} The composed api. */
	let api = null;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("answers isFrozen, isSealed, isExtensible and the descriptors as the plain value does", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The plain value on the api: the baseline the view must agree with.
		expect(Object.isFrozen(api.frozen.frozen)).toBe(true);
		expect(Object.isSealed(api.frozen.sealed)).toBe(true);
		expect(Object.isFrozen(api.frozen.Klass.prototype.list)).toBe(true);
		expect(Object.getOwnPropertyDescriptor(api.frozen.frozen, "a")).toEqual({
			value: 1,
			writable: false,
			enumerable: true,
			configurable: false
		});

		// Through the view `run.self()` hands.
		const throughView = await api.frozen.probeThroughRunView();
		expect(throughView.obj).toBe(true);
		expect(throughView.objExtensible).toBe(false);
		expect(throughView.objDescriptor).toEqual({
			value: 1,
			writable: false,
			enumerable: true,
			configurable: false
		});
		expect(throughView.sealed).toBe(true);
		expect(throughView.arr).toBe(true);

		// Through `self` inside a run.
		const throughSelf = await api.frozen.probeThroughSelfInRun();
		expect(throughSelf.obj).toBe(true);
		expect(throughSelf.objExtensible).toBe(false);
		expect(throughSelf.objDescriptor).toEqual({
			value: 1,
			writable: false,
			enumerable: true,
			configurable: false
		});
		expect(throughSelf.sealed).toBe(true);
		expect(throughSelf.arr).toBe(true);
	});

	it("holds a write through the view to what the value's closing refuses", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		const writes = await api.frozen.probeWritesThroughView();
		// A frozen member refuses the write, keeps its value, and the view keeps answering it closed.
		expect(writes.frozenWrite).toBe("TypeError");
		expect(writes.frozenReadBack).toBe(1);
		expect(writes.frozenStill).toBe(true);
		// A writable member of a sealed value takes the write and reads it back through the view; an add and a
		// deletion are refused, as on the sealed value itself.
		expect(writes.sealedWrite).toBe("taken");
		expect(writes.sealedReadBack).toBe(5);
		expect(writes.sealedAdd).toBe("TypeError");
		expect(writes.frozenDelete).toBe("TypeError");
		expect(writes.sealedStill).toBe(true);
		// The instance's values keep their own: what the run wrote stayed in the run.
		expect(api.frozen.frozen.a).toBe(1);
		expect(api.frozen.sealed.b).toBe(2);
	});

	it("reads a value the host closes after the run started as it stood then, open and writable in the run", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The run starts, the host freezes the value while it is open, and the run answers it as it stood then.
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		const pending = api.frozen.probeWhileHostCloses(gate);
		await new Promise((resolve) => setTimeout(resolve, 0));
		Object.freeze(api.frozen.open);
		release();

		const answers = await pending;
		expect(answers.sealed).toBe(false);
		expect(answers.extensible).toBe(true);
		// A write through the view is taken, as it was while the value stood open, and stays in the run.
		expect(answers.write).toBe("taken");
		expect(answers.readBack).toBe(7);
		expect(api.frozen.open.c).toBe(3);
	});

	it("answers the value's closing through a view the run closed too", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		const answers = await api.frozen.probeRunCloseThenRead();
		// The run's own closing of the view does not open the value's closing: the view answers frozen, and the
		// value it reads through is unchanged.
		expect(answers.frozen).toBe(true);
		expect(answers.extensible).toBe(false);
		expect(answers.readBack).toBe(1);
		expect(Object.isFrozen(api.frozen.frozen)).toBe(true);
	});

	it("lists the value's own keys as the plain value does, and inspect still shows the content", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		const throughView = await api.frozen.probeKeysAndInspect();
		// The keys a closed view reports are the plain value's own, with nothing of the framework's riding on them —
		// the plain node a reader holds outside a run carries the framework's inspect hook, and the view answers as
		// the plain value does. The inspect read still shows the content.
		expect(throughView.frozenKeys).toEqual(Reflect.ownKeys(Object.freeze({ a: 1 })));
		expect(throughView.frozenSymbols).toEqual([]);
		expect(throughView.frozenInspect).toContain("a: 1");
		expect(throughView.sealedKeys).toEqual(Reflect.ownKeys(Object.seal({ b: 2 })));
		expect(throughView.sealedInspect).toContain("b: 2");
		expect(throughView.arrKeys).toEqual(Reflect.ownKeys(Object.freeze([1, 2])));
		expect(throughView.arrInspect).toContain("1, 2");

		const afterRunClose = await api.frozen.probeKeysAndInspectAfterRunClose();
		// The same after the run closes the view itself: the keys are the value's own, and the inspect read shows
		// the content.
		expect(afterRunClose.frozenKeys).toEqual(Reflect.ownKeys(Object.freeze({ a: 1 })));
		expect(afterRunClose.frozenInspect).toContain("a: 1");
	});

	it("keeps a value's own inspect hook when the view closes", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The instance closes the value (extensibility only, so its own members stay as they are, the hook among
		// them) before the run starts.
		Object.preventExtensions(api.frozen.hooked);

		const answers = await api.frozen.probeHookSurvives();
		const sym = Symbol.for("nodejs.util.inspect.custom");
		// A value the instance closed: the hook is its own member, so the closed view reports it among its keys and
		// answers it as the value's own (the framework's hook would answer what the view reads through, not the
		// value's).
		expect(answers.closedKeys).toEqual(["d", sym]);
		expect(answers.closedSymbols).toEqual([sym]);
		// The hook is a function, which JSON.stringify drops: the descriptor's attributes are what the value holds.
		expect(JSON.parse(answers.closedDescriptor)).toEqual({ writable: true, enumerable: true, configurable: true });
		expect(answers.closedRead).toBe("hooked-content");
		// A value the run closes: the same.
		expect(answers.runClosedKeys).toEqual(["e", sym]);
		expect(answers.runClosedSymbols).toEqual([sym]);
		expect(answers.runClosedRead).toBe("hooked-open-content");
	});

	it("runs a value's own inspect-hook getter when the view closes", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The instance closes the value (extensibility only, its own accessor left as it is) before the run starts.
		Object.preventExtensions(api.frozen.getterHooked);

		const answers = await api.frozen.probeAccessorHookSurvives();
		const sym = Symbol.for("nodejs.util.inspect.custom");
		// A value the instance closed: the direct read of the member runs the value's getter, as on the plain value.
		expect(answers.closedKeys).toEqual(["f", sym]);
		expect(answers.closedSymbols).toEqual([sym]);
		expect(answers.closedRead).toBe("getter-hooked-content");
		// A value the run closes: the same.
		expect(answers.runClosedKeys).toEqual(["g", sym]);
		expect(answers.runClosedSymbols).toEqual([sym]);
		expect(answers.runClosedRead).toBe("getter-hooked-open-content");
	});

	it("reads a closed view's inspect key as the plain value's", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The accessor-hook value the instance closes (extensibility only, its own accessor left as it is) before
		// the run starts; the run closes the other accessor-hook value itself.
		Object.preventExtensions(api.frozen.getterHooked);

		const answers = await api.frozen.probeInspectReads();
		const sym = Symbol.for("nodejs.util.inspect.custom");
		// The plain values the views stand for, as the test holds them.
		const plainFrozen = Object.freeze({ a: 1 });
		const plainSealed = Object.seal({ b: 2 });
		const plainArr = Object.freeze([1, 2]);
		const plainHooked = { f: 6 };
		Object.defineProperty(plainHooked, sym, { get: () => "getter-hooked-content", enumerable: true, configurable: true });
		const plainHookedOpen = { g: 7 };
		Object.defineProperty(plainHookedOpen, sym, { get: () => "getter-hooked-open-content", enumerable: true, configurable: true });

		// The array's view inspects as the plain array does, and the direct read of the inspect key is the plain
		// value's own: undefined where the value holds none, its own hook where it does.
		expect(answers.arrInspect).toBe(util.inspect(plainArr));
		expect(answers.frozenKeyRead).toBe(plainFrozen[sym]);
		expect(answers.sealedKeyRead).toBe(plainSealed[sym]);
		expect(answers.arrKeyRead).toBe(plainArr[sym]);
		expect(answers.hookedKeyRead).toBe(plainHooked[sym]);

		// A value the run closes: the same.
		expect(answers.runFrozenKeyRead).toBe(plainFrozen[sym]);
		expect(answers.runSealedKeyRead).toBe(plainSealed[sym]);
		expect(answers.runArrKeyRead).toBe(plainArr[sym]);
		expect(answers.runHookedKeyRead).toBe(plainHookedOpen[sym]);
	});

	it("a closed surface answers as the plain value does, its keys, its closings and its rendering", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The plain twins, as the test holds them.
		const member = (value) => {
			value[Symbol.for("plain")] = "symbol-member";
			return value;
		};
		const plain = {
			keyFrozen: Object.freeze(member({ a: 1 })),
			keySealed: Object.seal(member({ b: 2 })),
			keyOpen: Object.preventExtensions(member({ c: 3 })),
			runKeyFrozen: Object.freeze(member({ g: 7 })),
			runKeySealed: Object.seal(member({ h: 8 })),
			runKeyOpen: Object.preventExtensions(member({ i: 9 }))
		};
		const inspect = (which) => util.inspect(plain[which]);

		// The instance closes the open kind (extensibility only) before the run starts.
		Object.preventExtensions(api.frozen.keyOpen);

		const seen = await api.slothlet.context.run({}, async () => {
			await api.frozen.closeShape("frozen");
			await api.frozen.closeShape("sealed");
			await api.frozen.closeShape("open");
			// The raw read through `api` inside the run: the node itself, as the host holds it.
			const raw = (which) => {
				const node = api.frozen[which];
				return {
					keys: Reflect.ownKeys(node),
					extensible: Object.isExtensible(node),
					sealed: Object.isSealed(node),
					frozen: Object.isFrozen(node)
				};
			};
			return {
				view: {
					keyFrozen: await api.frozen.readShape("keyFrozen"),
					keySealed: await api.frozen.readShape("keySealed"),
					keyOpen: await api.frozen.readShape("keyOpen"),
					runKeyFrozen: await api.frozen.readShape("runKeyFrozen"),
					runKeySealed: await api.frozen.readShape("runKeySealed"),
					runKeyOpen: await api.frozen.readShape("runKeyOpen")
				},
				raw: {
					keyFrozen: raw("keyFrozen"),
					keySealed: raw("keySealed"),
					keyOpen: raw("keyOpen"),
					runKeyFrozen: raw("runKeyFrozen"),
					runKeySealed: raw("runKeySealed"),
					runKeyOpen: raw("runKeyOpen")
				}
			};
		});

		const answer = (answers, which, kind, rawAnswersTheClosing = true) => {
			const view = answers.view[which];
			const raw = answers.raw[which];
			const held = plain[which];
			// The view's keys and rendering are the plain value's own. The rendering's content — the value's
			// members, its symbol member included — is the plain value's; node itself wraps a Proxy that answers
			// no inspect hook in `Proxy(…)`, which the closed view is by design (its hook is never an own key of
			// a closed surface), so the wrapper is stripped here and the exact-string form is reported rather
			// than asserted.
			expect(view.keys).toEqual(Reflect.ownKeys(held));
			expect(view.inspect.replace(/^Proxy\(/, "").replace(/\)$/, "")).toBe(inspect(which));
			// The raw node the host reads: the same keys.
			expect(raw.keys).toEqual(Reflect.ownKeys(held));
			if (kind === "open") {
				// A preventExtensions'd object: the closing answers not-extensible, and the view answers what the
				// raw node answers. (The node's sealing fixes its members, so it answers sealed where the plain
				// value does not — the node's own answer on next too, not this fix's.)
				expect(view.extensible).toBe(Object.isExtensible(held));
				if (rawAnswersTheClosing) expect(raw.extensible).toBe(Object.isExtensible(held));
				expect(view.sealed).toBe(raw.sealed);
				expect(view.frozen).toBe(raw.frozen);
				return;
			}
			// A frozen or sealed shape: the closings are the plain value's own, on the view — and on the raw node
			// when the instance's node took the closing (a run's own closing lives in the run).
			expect(view.sealed).toBe(Object.isSealed(held));
			expect(view.frozen).toBe(Object.isFrozen(held));
			if (rawAnswersTheClosing) {
				expect(raw.sealed).toBe(Object.isSealed(held));
				expect(raw.frozen).toBe(Object.isFrozen(held));
			}
		};

		// The instance's closings: a frozen, a sealed and a preventExtensions'd shape. The raw node the host reads
		// answers the closing as the instance's node took it.
		answer(seen, "keyFrozen", "frozen");
		answer(seen, "keySealed", "sealed");
		answer(seen, "keyOpen", "open");
		// The run's own closings, through the view: the view answers the plain value's closings, and the
		// instance's node stays as it was — a closing a run without a tree of its own makes is the run's.
		answer(seen, "runKeyFrozen", "frozen", false);
		answer(seen, "runKeySealed", "sealed", false);
		answer(seen, "runKeyOpen", "open", false);
		for (const which of ["runKeyFrozen", "runKeySealed", "runKeyOpen"]) {
			const raw = seen.raw[which];
			expect(raw.extensible).toBe(true);
			expect(raw.sealed).toBe(false);
			expect(raw.frozen).toBe(false);
		}
	});

	it("a run's view of a value the module closed outside the run renders the value's symbol members", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });

		// The module's own closing, made through `self` at the top level, outside every run; the run then reads
		// the value through its view.
		await api.frozen.sealTopShape();

		const rendering = await api.frozen.readTopShape();
		const member = (value) => {
			value[Symbol.for("plain")] = "symbol-member";
			return value;
		};
		const plain = Object.seal(member({ t: 10 }));
		// The rendering is the node's — what the running Node shows for a hook-less proxy: Node 26+ the target,
		// wrapped; Node 24 the node's own hook, unwrapped — the plain value's own with its symbol member
		// included (#1192).
		const showsTarget = Number(process.versions.node.split(".")[0]) >= 25;
		expect(rendering).toBe(showsTarget ? `Proxy(${util.inspect(plain)})` : util.inspect(plain));
	});
});
