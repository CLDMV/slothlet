/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/lib/probe.mjs
 *	@Date: 2026-12-07T04:48:54-08:00 (1796647734)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:00:16-08:00 (1796648416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Under Node's own loader: every case of the fixture, in every mode, runtime and permission mode, printed
 * as JSON.
 * @module api_tests/api_test_other_instance_import/lib/probe
 */
import slothlet from "@cldmv/slothlet";
import { runCases } from "./cases.mjs";

const PERMISSIONS = { off: undefined, on: { policy: "allow" }, disabled: { mode: "disabled" } };
const out = {};
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const [name, permissions] of Object.entries(PERMISSIONS))
			out[`${mode}/${runtime}/${name}`] = await runCases((base) =>
				slothlet({ base, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) })
			);
process.stdout.write(JSON.stringify(out));
