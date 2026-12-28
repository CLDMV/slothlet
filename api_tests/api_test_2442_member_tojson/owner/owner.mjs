/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2442_member_tojson/owner/owner.mjs
 *	@Date: 2026-12-26T10:49:21-08:00 (1798310961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T11:04:12-08:00 (1798311852)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The owner module: it may read its own vault, and it holds a `toJSON` on an object member, on an array element
 * and on a value of its own, each reading the vault (#2442).
 * @module api_test_2442_member_tojson.owner
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * An object member `m` holds a `toJSON` of the owner's: it reads the vault.
 */
export const o = { m: { toJSON: () => self.vault.forOwner } };

/**
 * An array element holds a `toJSON` of the owner's: it reads the vault.
 */
export const list = [{ toJSON: () => self.vault.forOwner }];

/**
 * A value whose own `toJSON` reads the vault.
 */
export const direct = { toJSON: () => self.vault.forOwner };

/**
 * The owner's own read of the vault, for the reader to call.
 * @returns {string} What the owner reads.
 */
export function readVault() {
	return self.vault.forOwner;
}
