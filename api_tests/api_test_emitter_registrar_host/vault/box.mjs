/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_host/vault/box.mjs
 *	@Date: 2026-12-22T03:42:31-08:00 (1797939751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:42:31-08:00 (1797939751)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1588 — the module the host listener's body reads: what the body's read answers tells what the
 * listener runs as.
 *
 * @module api_tests/api_test_emitter_registrar_host/vault/box
 */

/**
 * The guarded read.
 * @returns {string} A marker.
 * @public
 * @example
 * get(); // "vault"
 */
export function get() {
	return "vault";
}
