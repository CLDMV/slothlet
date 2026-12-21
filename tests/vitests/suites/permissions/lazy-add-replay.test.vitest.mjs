/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-add-replay.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:38:25-08:00 (1797817105)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1705 — a reload's replay of an add carries a window of its own, and drops what it refuses.
 *
 * @description
 * A reload replays the adds the instance's history holds, and the rules may have changed since an add ran: a replayed
 * add's walk can now make a call the rules refuse. The replay carries a walk window of its own — the calls it queues
 * are its own to settle, and a refusal of one is dropped rather than failing the reload — so the reload succeeds with
 * nothing reported, the way eager's replay does:
 *
 * - A reload whose replayed add's walk now makes a refused call resolves, and nothing reports unhandled.
 * - The replay's window is the replay's own: the calls it queued are the reloaded module's own, and the refusal is
 *   nobody's to fail the reload with.
 * - Eager's replay really runs the walk's read the rows' traps answer, so the eager answer is a real one.
 *
 * @module tests/vitests/suites/permissions/lazy-add-replay
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/api");
const MODS = path.resolve(HERE, "../../../../api_tests/api_test_1705_lazy_add_refusal/mods");

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

let api = null;
afterEach(async () => {
	delete globalThis.__replayArmed;
	delete globalThis.__replayTrapRan;
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }) => {
	api = await slothlet({ base: API, mode, runtime, silent: true, permissions: { policy: "allow" } });
	globalThis.self = api;
};

// The rejection a plain Node process would have died on, seen here and now, in the same assertions as
// the reload's own answer.
const floatsDuring = async (work) => {
	const floats = [];
	const onFloat = (reason) => floats.push(String(reason?.message ?? reason));
	process.on("unhandledRejection", onFloat);
	try {
		const settled = await work();
		for (let turns = 0; turns < 10; turns++) await new Promise((settle) => setTimeout(settle, 0));
		return { ...settled, floats };
	} finally {
		process.off("unhandledRejection", onFloat);
	}
};

describe.each(MODES)("Permissions > a reload's replay carries its own window > $name (#1705)", (config) => {
	it("a replay whose walk now makes a refused call does not fail the reload, and nothing reports", async () => {
		await open(config);
		globalThis.__replayArmed = true;
		await api.slothlet.api.add("replayable.probed.mod", MODS);
		// The rules changed since the add ran: the replay's walk now makes a call they refuse.
		api.slothlet.permissions.rules.add({ caller: "**", target: "secret.**", effect: "deny" });
		const { resolved, rejected, floats } = await floatsDuring(async () => {
			try {
				return { resolved: await api.slothlet.reload() };
			} catch (error) {
				return { rejected: error };
			}
		});
		expect(rejected).toBeUndefined();
		expect(resolved).toBeDefined();
		// The mount the replay brought back still answers, as the reloaded tree's own.
		expect(await api.replayable.probed.mod.hello()).toBe("hello");
		expect(floats).toEqual([]);
	});

	it("eager's replay really runs the read the walk makes, so its answer is a real one", async () => {
		await open(config);
		globalThis.__replayArmed = true;
		await api.slothlet.api.add("replayable.probed.mod", MODS);
		const before = globalThis.__replayTrapRan ?? 0;
		api.slothlet.permissions.rules.add({ caller: "**", target: "secret.**", effect: "deny" });
		await api.slothlet.reload();
		// The replay re-ran the add's walk through the walked Proxy: the trap ran again.
		expect(globalThis.__replayTrapRan ?? 0).toBeGreaterThan(before);
	});
});
