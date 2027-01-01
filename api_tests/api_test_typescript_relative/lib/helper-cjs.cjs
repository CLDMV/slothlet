/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typescript_relative/lib/helper-cjs.cjs
 *	@Date: 2026-05-17T22:01:23-07:00 (1779080483)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:14-08:00 (1798825274)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * CommonJS (`.cjs`) module imported with a relative specifier from a
 * TypeScript API module — relative imports must resolve `.cjs` too, not just
 * `.mjs`.
 * @returns {string} A fixed marker string.
 */
function pingCjs() {
	return "cjs-pong";
}

module.exports = { pingCjs };
