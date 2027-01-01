/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2442_member_tojson/vault/vault.mjs
 *	@Date: 2026-12-26T10:49:19-08:00 (1798310959)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:28-08:00 (1798824868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The vault module: what the owner's `toJSON` functions read, and what the reader is denied (#2442).
 * @module api_test_2442_member_tojson.vault
 */

/**
 * The value only the owner may read.
 */
export const forOwner = "OWNER-SECRET";
