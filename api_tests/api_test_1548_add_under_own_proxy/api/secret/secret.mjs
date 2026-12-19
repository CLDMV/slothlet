/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1548_add_under_own_proxy/api/secret/secret.mjs
 *	@Date: 2026-12-18T21:47:58-08:00 (1797659278)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T21:47:58-08:00 (1797659278)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The other module of the #1548 repro: the module a mount's walked Proxy reaches from its traps, once by a call
 * (`peek`) and once by a read that runs a getter (`vault.acc`), so the add's own walk is seen running the module's
 * code on another module's nodes.
 * @module api_test_1548_add_under_own_proxy/secret
 */

export default {
	/**
	 * A callable leaf the walked Proxy's trap calls.
	 * @returns {string} A fixed answer.
	 */
	peek() {
		return "peek";
	},

	vault: {
		/**
		 * A getter the walked Proxy's trap reads: reading it runs the module's code.
		 * @returns {string} A fixed answer.
		 */
		get acc() {
			return "acc";
		}
	}
};
