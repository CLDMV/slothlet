/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-write-outside-mount.test.vitest.mjs
 *	@Date: 2026-12-30T10:30:00-08:00 (1798655400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T10:59:07-08:00 (1798657147)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change the host makes through `api` from a run reaches the instance, also when the instance's tree
 * was mounted or reloaded outside the run after it started (#1423).
 *
 * @description
 * The issue's own example: a full-isolation run suspended at a gate, a mount (`api.slothlet.api.add`) or a reload made
 * outside the run while it is suspended, then the host's `api.data.k = 9` inside the run after the gate opens — the
 * write used to land on the copy of the tree the run was kept from its start and was lost: `api.data.k` read the old
 * value after the run. The instance retains the run's starting tree when its own tree changes, and the run answers that
 * retained copy; the host's change through `api` there is still the host's on the instance (see `hostOnInstance` in the
 * run layer). A mount or a reload made after the run resumed, and no outside change at all, kept reaching the instance;
 * those are pinned here beside the fixed rows. Partial isolation kept a run on the instance's own tree and reached the
 * instance throughout.
 *
 * Fixture: `api_tests/api_test_1423_host_write_run_mount` — `api/data/data.mjs` exporting `k`, and `slow/` a folder to
 * mount or to reload beside.
 * @module tests/vitestests/suites/run/run-host-write-outside-mount
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1423_host_write_run_mount/api");
const SLOW = path.resolve("api_tests/api_test_1423_host_write_run_mount/slow");

/**
 * What a read answers, or the code that names what reading it threw.
 * @param {Function} step - The read.
 * @returns {Promise<string|*>} The answer, or `ERR:` prefixed code.
 */
async function answer(step) {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.constructor?.name}`;
	}
}

describe.each(["eager", "lazy"])(
	"a host write through api from a run reaches the instance across an outside mount (#1423) > %s",
	(mode) => {
		let opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the instance and run the host's write from a scope suspended at a gate, with the outside change made when
		 * the row asks for it.
		 * @param {object} options - The row's shape.
		 * @param {string} options.isolation - The run's isolation ("full" or "partial").
		 * @param {"none"|"mount"|"reload"} options.outside - The change made outside the run.
		 * @param {"suspended"|"resumed"} options.when - Whether the change is made while the run waits at the gate or after it resumed.
		 * @returns {Promise<*>} What `api.data.k` answers after the run settled.
		 */
		async function hostWriteAcrossOutsideChange({ isolation, outside, when }) {
			const api = await slothlet({ base: BASE, mode, silent: true });
			opened.push(api);
			let openGate;
			const gate = new Promise((resolve) => {
				openGate = resolve;
			});
			const run = api.slothlet.context.scope({
				context: {},
				isolation,
				fn: async () => {
					await gate;
					api.data.k = 9;
				}
			});
			const outsideChange = async () => {
				if (outside === "mount") await api.slothlet.api.add("slow", SLOW);
				else if (outside === "reload") await api.slothlet.reload(".");
			};
			if (when === "suspended") await outsideChange();
			openGate();
			if (when === "resumed") await outsideChange();
			await run;
			return answer(() => api.data.k);
		}

		it("the write lands when the outside change is a mount made while the run is suspended", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "full", outside: "mount", when: "suspended" })).toBe(9);
		});

		it("the write lands when the outside change is a reload made while the run is suspended", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "full", outside: "reload", when: "suspended" })).toBe(9);
		});

		it("the write lands when the outside change is a mount made after the run resumed", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "full", outside: "mount", when: "resumed" })).toBe(9);
		});

		it("the write lands when nothing changes outside the run", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "full", outside: "none", when: "resumed" })).toBe(9);
		});

		it("the write lands under partial isolation with a mount made while the run is suspended", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "partial", outside: "mount", when: "suspended" })).toBe(9);
		});

		it("the write lands under partial isolation with a reload made while the run is suspended", async () => {
			expect(await hostWriteAcrossOutsideChange({ isolation: "partial", outside: "reload", when: "suspended" })).toBe(9);
		});
	}
);
