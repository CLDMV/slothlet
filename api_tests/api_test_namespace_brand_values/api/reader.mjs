/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_brand_values/api/reader.mjs
 *	@Date: 2026-12-01T08:13:19-08:00 (1796141599)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:28:44-08:00 (1796142524)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that runs the fixture's probes on the values in the framework's namespace, reached through
 * `self.slothlet` and through the namespace the host hands it.
 * @module api_test_namespace_brand_values.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { attempt, probe } from "../lib/probes.mjs";

/**
 * Run the probes on the values reached through `self.slothlet`.
 * @returns {object} The outcomes, or what reaching the values threw.
 */
export function viaSelf() {
	const reference = attempt(() => self.slothlet.diag.reference);
	return reference.error ? { reach: reference.error } : probe(reference.value);
}

/**
 * Run the probes on the values reached through the namespace the host handed over.
 * @param {object} reference - The host's `slothlet.diag.reference`.
 * @returns {object} The outcomes, or what reaching the values threw.
 */
export function viaHanded(reference) {
	return probe(reference);
}
