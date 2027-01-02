/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_browser/api/vault/vault.mjs
 *	@Date: 2026-12-08T10:16:16-08:00 (1796753776)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:02-08:00 (1798825082)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The member a deny rule keeps to its own module. */
export const secret = "s";

/**
 * A callable member: the call of it is what a resumed call's denial is taken from.
 * @returns {string} The secret.
 */
export const get = () => secret;
