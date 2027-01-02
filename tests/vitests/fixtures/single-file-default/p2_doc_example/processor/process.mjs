/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/single-file-default/p2_doc_example/processor/process.mjs
 *	@Date: 2026-11-14T08:20:39-08:00 (1794673239)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:02-08:00 (1798825382)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview F05's own example (docs/API-RULES/API-FLATTENING.md): `processor/process.mjs` exporting a default
 * function named `processor`.
 * @module single-file-default.p2_doc_example
 */

/**
 * Upper-case the input.
 * @param {string} [input=""] - Text.
 * @returns {string} Where it comes from, then the text upper-cased.
 */
export default function processor(input = "") {
	return `processor/process.mjs:default${input.toUpperCase()}`;
}
