/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-write-inrun-tree.test.vitest.mjs
 *	@Date: 2027-01-01T21:47:19-08:00 (1798868839)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T23:15:31-08:00 (1798874131)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host write made inside a run keeps its answer when the run goes on to get a tree of its own (#1423),
 * and a host write of a module's setter runs that setter once.
 *
 * @description
 * Two shapes, both after the instance changed its tree outside an open run, so the run answers a tree it kept:
 *
 * - The host writes through `api` inside the run, then a framework operation inside the run (a mount) gives the run a
 *   tree of its own, built as of the run's start with the run's kept changes written in. The host's write is one of
 *   those kept changes: the read after the mount answers what the write put there.
 * - The host writes a module's setter through `api` inside the run. The run's tree and the instance's share the
 *   module, so the change is made once on the module's state and mirrored as bookkeeping only: the setter runs once.
 *
 * The setter rows run eager only: under lazy the write itself is lost on next as well (the setter never runs in
 * either tree), which is next's own behaviour, not this change's, and is not asserted here.
 *
 * Fixture `api_test_1423_host_write_run_mount`: `api/data/data.mjs` exporting `k`, `api/acc/acc.mjs` a default object
 * whose `entry` setter pushes to the module's own log (read back with `entries()`, a call, so a lazy node is loaded
 * before the read), and `slow/` a folder to mount.
 *
 * Eager and lazy, async and live, full and partial isolation for the write-and-mount rows; eager only, async and live,
 * full and partial isolation for the setter rows.
 *
 * @module tests/vitests/suites/run/run-host-write-inrun-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1423_host_write_run_mount/api");
const SLOW = path.resolve("api_tests/api_test_1423_host_write_run_mount/slow");

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, isolation });

const EAGER_CONFIGS = CONFIGS.filter((config) => config.mode === "eager");

/**
 * Boot the instance and run a scope suspended at a gate, with an outside change made while it waits.
 * @param {object} shape - The row's shape.
 * @param {string} mode - The instance's load mode ("eager" or "lazy").
 * @param {string} runtime - The instance's runtime ("async" or "live").
 * @param {string} isolation - The run's isolation ("full" or "partial").
 * @param {"reload"|"mount"} shape.outside - The change made outside the run while it is suspended.
 * @param {function(object, object): Promise<void>} shape.inside - What the run does once the gate opens; it
 *   records its reads on the `seen` object the row passes, with the api it reads through.
 * @param {object} shape.seen - What the run read, by name.
 * @returns {Promise<object>} The api.
 */
async function runWithOutsideChange({ mode, runtime, isolation, outside, inside, seen }) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	let openGate;
	const gate = new Promise((resolve) => {
		openGate = resolve;
	});
	const run = api.slothlet.context.scope({
		context: {},
		isolation,
		fn: async () => {
			await gate;
			await inside(seen, api);
		}
	});
	if (outside === "mount") await api.slothlet.api.add("slow", SLOW);
	else await api.slothlet.reload(".");
	openGate();
	await run;
	return api;
}

describe.each(CONFIGS)(
	"a host write inside a run keeps its answer across the run's own tree (#1423) > $mode/$runtime/$isolation",
	({ mode, runtime, isolation }) => {
		let opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		it("the host's write inside the run reads back after the run mounts a module", async () => {
			const seen = {};
			const api = await runWithOutsideChange({
				mode,
				runtime,
				isolation,
				outside: "reload",
				seen,
				inside: async (at, api) => {
					at.k = undefined;
					api.data.k = 9;
					await api.slothlet.api.add("slow", SLOW);
					at.k = api.data.k;
				}
			});
			opened.push(api);
			expect(seen.k).toBe(9);
		});
	}
);

describe.each(EAGER_CONFIGS)(
	"a host write of a module's setter after an outside mount runs the setter once (#1423) > $runtime/$isolation",
	({ runtime, isolation }) => {
		let opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		it("the setter runs once, on the module's shared state", async () => {
			const seen = {};
			const api = await runWithOutsideChange({
				mode: "eager",
				runtime,
				isolation,
				outside: "mount",
				seen,
				inside: async (at, api) => {
					api.acc.entry = "a";
					at.log = await api.acc.entries();
				}
			});
			opened.push(api);
			expect(seen.log).toEqual(["a"]);
			expect(await api.acc.entries()).toEqual(["a"]);
		});
	}
);
