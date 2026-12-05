/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/handed-record-after-reload.test.vitest.mjs
 *	@Date: 2026-12-03T00:00:00-08:00 (1796284800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T00:00:00-08:00 (1796284800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The record of which module handed an object to the host answers for the module while the instance is
 * up, also after that module has been reloaded or removed (#1144): the host handing the object on to a second module
 * reaches it through the record, as a view of the object, both while the module is mounted and afterwards — the record
 * holds the module weakly, so it is the instance going away (shut down, dropped) that lets the record go, not the
 * module's own mount ([#1144](https://github.com/CLDMV/slothlet/issues/1144), the collected-after-shutdown rows in
 * `instance-collected-after-caught-denial.test.vitest.mjs` beside this file). A reload keeps the module's own wrapper,
 * and after a remove the instance's records of the module still reach its wrapper, so in both cases the record keeps
 * answering while the instance lives and the second module is handed the view, never the object raw.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_handed_record_stale/handed-record.mjs` loads an instance with two mounted modules, has the first
 * return an object (which the record covers), hands it to the second module, reloads or removes the first module, drops
 * what the operations left behind, hands the object to the second module again and reports what it made of it each
 * time — the second module reports whether it holds a view (`util.types.isProxy`) and the object's own count.
 * @module tests/vitests/suites/lifecycle/handed-record-after-reload
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_handed_record_stale/handed-record.mjs"
);

/**
 * Runs the probe child and answers what it reported. The child's exit status is asserted rather than its stderr: the
 * verdict is the child's stdout alone, and an unrelated engine warning there must not fail the check (only what the
 * child itself signals does — a crash shows in the status).
 * @param {string[]} args - The probe's arguments (mode, operation).
 * @returns {object} What the probe reported, or `{ skipped: true }` where the platform has no `gc()`.
 */
function probe(args) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, ...args], {
		encoding: "utf8",
		timeout: 90_000
	});
	expect(run.status).toBe(0);
	return JSON.parse(run.stdout.trim());
}

describe("the handed record answers for its module while the instance is up, also after a reload or remove", () => {
	for (const mode of ["eager", "lazy"]) {
		for (const operation of ["reload", "remove"]) {
			it(`${mode}, after the module is ${operation}d the host hands its object on through the record`, (ctx) => {
				const out = probe([mode, operation]);
				if (out.skipped) return ctx.skip();
				expect(out.before).toEqual({ proxy: true, n: 1 });
				expect(out.after).toEqual({ proxy: true, n: 2 });
			}, 120_000);
		}
	}
});
