/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/native-probe.mjs
 *	@Date: 2026-10-17T21:34:46-07:00 (1792298086)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:50-07:00 (1792304210)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Native-Node probe for #626: runs the raw-leaf-import scenario OUTSIDE any vite module graph, so
 * the leaves load through Node's own resolver and slothlet's loader hooks. Prints one JSON line of outcomes,
 * keyed by configuration, for the test to compare with the same scenario run under vite.
 * @module api_test_raw_leaf_import.nativeProbe
 * @internal
 */
import slothlet from "@cldmv/slothlet";
import { runScenario } from "./scenario.mjs";

const out = await runScenario(slothlet, (tag) => import(new URL(`./api/callee/ops.mjs?host=${tag}`, import.meta.url).href));
process.stdout.write(JSON.stringify(out) + "\n");
