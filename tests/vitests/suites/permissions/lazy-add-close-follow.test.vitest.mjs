/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-close-follow.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1705 — the close's follow of a maker's own chain stays the instance's own.
 *
 * @description
 * When a walk's refused call is one its maker reacted to, the close follows the promises the maker's own reactions
 * derived from the queued call, to take a refusal of them nobody reacted to as the walk's own. The follow waits the
 * way a load waits — registered with the instance — and what it reads of the maker's chain stays the maker's:
 *
 * - A chain the maker never finished (its catch hands back a promise that never settles) does not hold the add past
 *   the instance's end: a shutdown settles the follow, and the add's promise settles with it.
 * - A rejection of the maker's chain that is not the call's refusal is not the close's to absorb: plain JavaScript
 *   would report the chain unhandled, and the follow leaves it so instead of hiding it — a catch that throws its own
 *   error reports, the way the same chain outside slothlet does.
 *
 * @module tests/vitests/suites/permissions/lazy-add-close-follow
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");
const DENIED = "PERMISSION_DENIED";

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
	delete globalThis.__walkShape;
	delete globalThis.__walkArmed;
	delete globalThis.__walkShot;
	delete globalThis.__walkHoldMaker;
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }) => {
	api = await slothlet({
		base: API,
		mode,
		runtime,
		silent: true,
		permissions: { policy: "allow", rules: [{ caller: "**", target: "secret.**", effect: "deny" }] }
	});
	globalThis.self = api;
};

const arm = (shape, config) => {
	globalThis.__walkShape = shape;
	globalThis.__walkArmed = true;
	globalThis.__walkShot = false;
	globalThis.__walkHoldMaker = config?.mode === "lazy";
};

// The add's answer, raced against a cut so a window that never closes fails the row instead of hanging it. The
// floats are the rejections nothing handled: what plain JavaScript would report, and what the follow must leave so.
const answer = async (add, ms = 2000) => {
	const floats = [];
	const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
	process.on("unhandledRejection", onFloat);
	try {
		const settled = await Promise.race([
			add.then(
				(value) => ({ resolved: value }),
				(error) => ({ rejected: error })
			),
			new Promise((resolve) => setTimeout(() => resolve({ hung: true }), ms))
		]);
		for (let turns = 0; turns < 10; turns++) await new Promise((settle) => setTimeout(settle, 0));
		return { ...settled, floats };
	} finally {
		process.off("unhandledRejection", onFloat);
	}
};

const settled = (add) =>
	add.then(
		(value) => ({ resolved: value }),
		(error) => ({ rejected: error })
	);

describe.each(MODES)("Permissions > the close's follow of a maker's chain stays the instance's own > $name (#1705)", (config) => {
	it("a chain the maker never finished does not hold the add past the instance's end", async () => {
		await open(config);
		arm("followHang", config);
		const add = api.slothlet.api.add("walker.probed.mod", MODS);
		const held = settled(add);
		// The add's own answer, or the shutdown's: whichever settles it first. The instance ends with the chain
		// still pending, and the follow the close holds must not keep the add waiting past it.
		const floats = [];
		const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
		process.on("unhandledRejection", onFloat);
		try {
			await api.shutdown();
			const { resolved, rejected } = await held;
			expect(resolved !== undefined || rejected !== undefined).toBe(true);
		} finally {
			process.off("unhandledRejection", onFloat);
		}
		expect(floats).toEqual([]);
	});

	it("a rejection of the maker's chain that is not the call's refusal is left reporting, as plain JavaScript would", async () => {
		// The plain-JS twin: the same chain outside slothlet — a rejection handled by a catch that throws its
		// own — ends in a rejection nothing handles, and reports.
		{
			const floats = [];
			const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
			process.on("unhandledRejection", onFloat);
			try {
				void Promise.reject(new Error(DENIED)).catch(() => {
					throw new Error("follow-x");
				});
				for (let turns = 0; turns < 10; turns++) await new Promise((settle) => setTimeout(settle, 0));
				expect(floats).toEqual(["follow-x"]);
			} finally {
				process.off("unhandledRejection", onFloat);
			}
		}
		await open(config);
		arm("followThrow", config);
		const { resolved, rejected, floats } = await answer(api.slothlet.api.add("walker.probed.mod", MODS));
		// The maker's catch recorded the call's refusal by throwing its own: the add keeps the answer the maker's
		// own reaction leaves it — lazy mounts, eager's inline run refuses at the call line before the catch ever
		// attaches — and in lazy the chain's own rejection is not hidden by the follow. It reports, as the twin's
		// does; in eager there is no chain, and nothing of it reports.
		if (config.mode === "eager") {
			expect(resolved).toBeUndefined();
			expect(rejected?.code).toBe(DENIED);
			expect(floats).toEqual([]);
		} else {
			expect(rejected).toBeUndefined();
			expect(typeof resolved).toBe("string");
			expect(floats).toEqual(["follow-x"]);
		}
	});
});
