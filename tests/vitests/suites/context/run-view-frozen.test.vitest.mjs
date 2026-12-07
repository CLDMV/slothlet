/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-frozen.test.vitest.mjs
 *	@Date: 2026-12-06T22:02:43-08:00 (1796623363)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T22:16:53-08:00 (1796624213)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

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
 * Fixture (written at run time): one module holding a frozen object, a sealed object, and a frozen
 * array on a class's prototype — the shape the issue names — plus a probe leaf reading each through
 * the run's view and a second one reading each through `self` inside a run.
 *
 * @module tests/vitests/suites/context/run-view-frozen
 */

import path from "node:path";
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
			"",
			"export const frozen = Object.freeze({ a: 1 });",
			"export const sealed = Object.seal({ b: 2 });",
			"export class Klass {}",
			"Klass.prototype.list = Object.freeze([1, 2]);",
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
		if (api) {
			await api.slothlet.shutdown();
			api = null;
		}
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
});
