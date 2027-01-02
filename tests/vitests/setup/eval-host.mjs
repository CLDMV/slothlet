/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/eval-host.mjs
 *	@Date: 2026-12-29T13:43:33-08:00 (1798580613)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:05-08:00 (1798825385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared eval-into-host helpers the suites re-declared per file.
 * @module tests/vitests/setup/eval-host
 */

/**
 * Evaluate source with the API proxy as `self`.
 * @param {object} api - Slothlet API proxy.
 * @param {string} src - Source text to evaluate.
 * @returns {unknown} The evaluation's outcome.
 */
export function asHost(api, src) {
	return new Function("self", `return (${src});`)(api);
}

/**
 * Evaluate source with an arbitrary holder as `self`.
 * @param {object} holder - The value bound as `self`.
 * @param {string} src - Source text to evaluate.
 * @returns {unknown} The evaluation's outcome.
 */
export function plainEval(holder, src) {
	return new Function("self", `return (${src});`)(holder);
}

/**
 * Evaluate a list of sources with one holder as `self`, answering each outcome in order.
 * @param {object} holder - The value bound as `self`.
 * @param {string[]} reads - The sources to evaluate.
 * @returns {Promise<unknown[]>} The outcomes.
 */
export async function plainReads(holder, reads) {
	const out = [];
	for (const src of reads) out.push(await plainEval(holder, src));
	return out;
}
