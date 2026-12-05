/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_upsert_write_gate/writer/writer.mjs
 *	@Date: 2026-12-01T09:08:11-08:00 (1796144891)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T09:13:07-08:00 (1796145187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The writer: runs the steps on the owner's values read through `self`, and on the framework namespace's
 * `reference` values, read through `self.slothlet` or handed over by the host.
 * @module api_test_upsert_write_gate.writer
 */
import { self } from "@cldmv/slothlet/runtime";
import { run } from "../lib/upserts.mjs";

/**
 * Run the steps on the owner's values.
 * @returns {object} What `run` reports.
 */
export function viaSelf() {
	return run(() => ({ map: self.owner.map, weakMap: self.owner.weakMap }));
}

/**
 * Run the steps on the namespace's `reference` values, read through `self.slothlet`.
 * @returns {object} What `run` reports.
 */
export function viaNamespace() {
	return run(() => ({ map: self.slothlet.diag.reference.map, weakMap: self.slothlet.diag.reference.weakMap }));
}

/**
 * Run the steps on the namespace's `reference` values, through the namespace the host handed over.
 * @param {object} reference - The host's `api.slothlet.diag.reference`.
 * @returns {object} What `run` reports.
 */
export function viaHanded(reference) {
	return run(() => ({ map: reference.map, weakMap: reference.weakMap }));
}
