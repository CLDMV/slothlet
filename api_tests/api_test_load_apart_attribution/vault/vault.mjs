/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/vault/vault.mjs
 *	@Date: 2026-12-08T04:26:54-08:00 (1796732814)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T05:26:02-08:00 (1796736362)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Members a deny rule can name. */
export const secret = "s";
export const open = "o";

/**
 * A callable member: the call of it is what a resumed call's denial is taken from.
 * @returns {string} The secret.
 */
export const get = () => secret;
