/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_captured_node/api/calls/calls.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T20:11:06-08:00 (1796962266)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that captures a node of its own before a run and writes through it inside one.
 */
import { self } from "@cldmv/slothlet/runtime";

/** The node the module captured. */
let held = null;

/**
 * Capture the module's own `data` node, before any run.
 * @returns {boolean} Whether the node was captured.
 */
export function capture() {
	held = self.data;
	return held.obj2 === self.data.obj2;
}

/**
 * Write a member through the captured node, and read it back through the same node.
 * @returns {*} What the member reads back.
 */
export function writeRoot() {
	held.obj2.rg = "written";
	return held.obj2.rg;
}

/**
 * Read a member through the captured node.
 * @returns {*} What the member reads.
 */
export function heldReadA() {
	return held.obj2.a;
}
