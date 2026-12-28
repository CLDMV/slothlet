/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1817_binding_capability/api/vault/read.mjs
 *	@Date: 2026-12-19T23:06:48-08:00 (1797750408)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:31:13-08:00 (1798342273)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base for the inspector capability tests: one leaf the probing modules are denied, holding a value
 * of its own.
 *
 * @module api_tests/api_test_inspector_capability/base/vault/read
 */

const internalValue = "vault-internal";

/**
 * The vault's value.
 * @returns {string} A marker.
 * @public
 * @example
 * api.vault.read(); // "vault-internal"
 */
export function read() {
	return internalValue;
}
