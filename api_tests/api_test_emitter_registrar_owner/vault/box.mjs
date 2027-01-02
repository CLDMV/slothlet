/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_owner/vault/box.mjs
 *	@Date: 2026-12-21T14:12:26-08:00 (1797891146)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:13:44-08:00 (1797891224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the module the registered listener's body reads: what the body's read answers tells what the
 * listener runs for.
 *
 * @module api_tests/api_test_emitter_registrar_owner/vault/box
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
