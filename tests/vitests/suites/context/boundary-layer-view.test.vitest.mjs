/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/boundary-layer-view.test.vitest.mjs
 *	@Date: 2026-11-30T11:47:41-08:00 (1796068061)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:51-08:00 (1798825431)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The shared layer registry's view of a patch reports what the patch wraps only once the patch is off.
 *
 * @description
 * Every copy of slothlet registers its patches of built-ins (schedulers, listeners, cloning, the `Function`
 * constructor) in one registry on the global object, so a copy installed later can look through a layer another copy
 * has switched off. A layer that is on is reported as on, with nothing under it: what a copy wraps while its layer is
 * on is that copy's own.
 */

import path from "node:path";
import { EventEmitter } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "boundary-layer-view");
const LAYERS = Symbol.for("slothlet.boundaryPatch.layers");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "api", "probe"), { recursive: true });
	writeFileSync(
		path.join(ROOT, "api", "probe", "probe.mjs"),
		[
			"export function wrapped(name) {",
			'\tconst registry = globalThis[Symbol.for("slothlet.boundaryPatch.layers")];',
			"\tconst targets = { Function: globalThis.Function, structuredClone: globalThis.structuredClone };",
			"\tconst entry = registry?.get(targets[name]);",
			'\treturn entry === undefined ? "none" : typeof entry.below;',
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The patched values to look up, by name.
 * @returns {Array<[string, *]>} Name and installed value.
 */
const installed = () => [
	["Function", globalThis.Function],
	["structuredClone", globalThis.structuredClone],
	["EventTarget.prototype.addEventListener", EventTarget.prototype.addEventListener],
	["EventEmitter.prototype.on", EventEmitter.prototype.on],
	["process.nextTick", process.nextTick],
	["setTimeout", globalThis.setTimeout]
];

describe.each(["async", "live"])("the layer registry's view of a patch > %s", (runtime) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("reports a layer that is on with nothing under it", async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, silent: true, permissions: { policy: "allow" } });
		await api.probe.wrapped("Function");
		const views = installed()
			.map(([name, value]) => [name, globalThis[LAYERS]?.get(value)])
			.filter(([, view]) => view !== undefined && view.active === true);
		expect(views.length).toBeGreaterThan(0);
		for (const [name, view] of views) expect([name, view.below]).toEqual([name, undefined]);
	});

	it("gives a leaf reading the registry nothing under a layer that is on", async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, silent: true, permissions: { policy: "allow" } });
		expect(await api.probe.wrapped("Function")).toBe("undefined");
		expect(await api.probe.wrapped("structuredClone")).toBe("undefined");
	});

	it("reports what a layer wraps once it is off", async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, silent: true, permissions: { policy: "allow" } });
		await api.probe.wrapped("Function");
		const wrapper = globalThis.Function;
		const view = globalThis[LAYERS]?.get(wrapper);
		await api.slothlet.shutdown();
		api = null;
		if (view !== undefined) {
			expect(view.active).toBe(false);
			expect(view.below).not.toBeUndefined();
		}
	});
});
