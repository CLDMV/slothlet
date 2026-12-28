/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-shared.test.vitest.mjs
 *	@Date: 2026-12-25T18:00:00-08:00 (1798250400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:00:00-08:00 (1798250400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run reads a node whose object another file holds, after a call from outside into that file (#2287).
 * @description
 * A call from outside into a file saves the objects the file holds, also one another file exports. The runs open then
 * read that object as saved: its node keeps the members it holds beside the object, and a call the rules refuse stays
 * refused, as it is outside a run.
 *
 * Fixture: `api_tests/api_test_2287_own_variable_shared`.
 * @module tests/vitests/suites/run/run-own-variable-shared
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { CONFIGS, makeRig } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable_shared/api");

/**
 * A rule set that refuses the reader one call.
 * @param {string} target - The path refused.
 * @returns {object} The instance options.
 */
const refuse = (target) => ({
	permissions: { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target, effect: "deny" }] }
});

describe.each(CONFIGS.filter(({ permissions }) => permissions === "none"))(
	"a node whose object another file holds ($mode, $runtime)",
	(config) => {
		let rig;

		/**
		 * An instance with every file loaded and the objects held by the other file.
		 * @param {object} [extra] - More options for the instance.
		 * @returns {Promise<void>}
		 */
		async function start(extra) {
			rig = await makeRig(BASE, config, extra);
			await rig.api.data.noop();
			await rig.api.dflt.extra;
			await rig.api.other.fill();
		}
		afterEach(async () => {
			await rig.close();
			delete globalThis.__shared2287;
		});

		it("keeps the named exports beside an object default another file hands out", async () => {
			await start();
			const run = await rig.open();
			await rig.lane.out(() => rig.api.other.give());
			expect(await run.do((v) => Object.keys(v.dflt).sort())).toEqual(["a", "extra", "fn"]);
			expect(await run.do((v) => v.dflt.extra)).toBe(5);
			expect(await run.do((v) => v.dflt.fn())).toBe(6);
		});

		it("refuses a call of an inherited method the instance has one of its own for since the run started", async () => {
			await start(refuse("data.box.meth"));
			const run = await rig.open();
			await rig.lane.out(() => rig.api.other.noop());
			await rig.lane.out(() => rig.api.other.swap());
			await expect(run.do((v) => v.reader.meth())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		});

		it("refuses a call of a function replaced since the run started the rules refuse", async () => {
			await start(refuse("data.acc.arrow"));
			await rig.api.data.swap();
			const run = await rig.open();
			await rig.lane.out(() => rig.api.other.noop());
			await rig.lane.out(() => rig.api.other.swap());
			await expect(run.do((v) => v.reader.arrow())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		});
	}
);
