/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-live-first-call-caller.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1628 — the call that first loads its target is answered by the rules for the leaf that makes it.
 *
 * @description
 * A deny on the calling leaf (`m.l5`) refuses its call to the target on the first call as on every later one, in all
 * four configurations and in every place (outside a run, `run()`, a partial and a full scope). A deny on another leaf
 * allows it, and so does a deny on a leaf that is not on the path. Each drive opens its own instance, so the first
 * call is the one that loads the target.
 *
 * @module tests/vitests/suites/permissions/lazy-live-first-call-caller
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1628_first_call_caller");
const DENIED = "PERMISSION_DENIED";
const BASE = [{ caller: "**", target: "**", effect: "allow" }];

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });
const PLACES = ["outside", "run", "partial", "full"];

let api = null;
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }, caller) => {
	api = await slothlet({
		base: DIR,
		silent: true,
		mode,
		runtime,
		permissions: { policy: "allow", rules: [...BASE, { caller, target: "t.**", effect: "deny" }] }
	});
	return api;
};

const drive = async (leaf, place) => {
	const call = () => api.m[leaf]();
	const wrapped =
		place === "outside"
			? call
			: place === "run"
				? () => api.slothlet.context.run({}, call)
				: () => api.slothlet.context.scope({ context: {}, fn: call, isolation: place });
	try {
		return await wrapped();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

describe.each(MODES)("Permissions > first call that loads the target > $name (#1628)", (config) => {
	for (const leaf of ["l5", "l4", "chainRun"]) {
		for (const place of PLACES) {
			it(`${leaf} refused on the first call and the next, ${place}, under a deny on m.l5`, async () => {
				await open(config, "m.l5");
				expect(await drive(leaf, place)).toBe(DENIED);
				expect(await drive(leaf, place)).toBe(DENIED);
			});
			it(`${leaf} allowed on the first call and the next, ${place}, under a deny on another leaf`, async () => {
				await open(config, "m.other");
				expect(await drive(leaf, place)).toBe(42);
				expect(await drive(leaf, place)).toBe(42);
			});
		}
	}
	it("a deny on the leaf refuses its own first call, and the control leaf stays allowed", async () => {
		await open(config, "m.l5");
		expect(await drive("other", "outside")).toBe(42);
		expect(await drive("l5", "outside")).toBe(DENIED);
	});
});

const DIR_FILES = path.resolve(HERE, "../../../../api_tests/api_test_1628_first_call_caller_files");

const openFiles = async ({ mode, runtime }, rule) => {
	api = await slothlet({
		base: DIR_FILES,
		silent: true,
		mode,
		runtime,
		permissions: { policy: "allow", rules: [...BASE, rule] }
	});
	return api;
};

const answer = async (leaf) => {
	try {
		return await api.r[leaf]();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

describe.each(MODES)("Permissions > first call, leaves in separate files > $name (#1628)", (config) => {
	it("a deny on the target refuses a call whose run closed before it went through", async () => {
		await openFiles(config, { caller: "**", target: "t.**", effect: "deny" });
		expect(await answer("lateRunL5")).toBe(DENIED);
		expect(await answer("lateRunL5")).toBe(DENIED);
	});
	for (const leaf of ["nested", "partial", "full", "timer", "chainRun"]) {
		it(`${leaf} is refused on the first call and the next under a deny on a.l5`, async () => {
			await openFiles(config, { caller: "a.l5", target: "t.**", effect: "deny" });
			expect(await answer(leaf)).toBe(DENIED);
			expect(await answer(leaf)).toBe(DENIED);
		});
	}
	for (const leaf of ["chainRun", "nested"]) {
		it(`${leaf} is allowed on the first call and the next under a deny on r.**`, async () => {
			await openFiles(config, { caller: "r.**", target: "t.**", effect: "deny" });
			expect(await answer(leaf)).toBe(42);
			expect(await answer(leaf)).toBe(42);
		});
	}
	const both = async () => {
		await openFiles(config, { caller: "a.l5", target: "t.**", effect: "deny" });
		expect(await answer("both")).toEqual([DENIED, 42]);
		expect(await answer("both")).toEqual([DENIED, 42]);
	};
	// #1633: on the live runtime the second call in the same run answers the first call's denial.
	const together = "two calls started together in one run are answered one by one under a deny on a.l5";
	if (config.runtime === "live") it.todo(`${together} (#1633)`);
	else it(together, both);
});
