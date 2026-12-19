/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/record.mjs
 *	@Date: 2026-12-12T13:18:43-08:00 (1797110323)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:09:50-08:00 (1797116990)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Records the table's answers, to be run on `origin/next` (`node --conditions=slothlet-dev record.mjs`): prints the JSON
 * that `next-answers.json` holds, keyed by `mode-runtime`, between `@@BEGIN@@` and `@@END@@` lines.
 * @module api_test_structure_close_option.record
 */

import slothlet from "@cldmv/slothlet";
import { runTable } from "./table.mjs";

const recorded = {};
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) recorded[`${mode}-${runtime}`] = await runTable(slothlet, { mode, runtime });
process.stdout.write(`@@BEGIN@@\n${JSON.stringify(recorded, null, "\t")}\n@@END@@\n`);
