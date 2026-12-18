/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1548_add_under_own_proxy/api/data2/data2.mjs
 *	@Date: 2026-12-18T08:06:30-08:00 (1797609990)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T08:22:40-08:00 (1797610960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module of the #1548 repro: its export holds members whose values are the module's own Proxies,
 * and three mounts it performs from its own code — one under a plain Proxy member, one beside it, one
 * under a Proxy member whose traps answer a function of the module's own.
 * @module api_test_1548_add_under_own_proxy/data2
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The one function the trapped Proxy answers for `fn`, held stable so every read answers the same
 * function and a mount under it lands on the node the api answers with.
 * @returns {string} A fixed answer.
 */
let trappedFn;
const trappedAnswer = () => {
	trappedFn ??= function probe() {
		return "probe";
	};
	return trappedFn;
};

export default {
	deep: {
		l2: new Proxy({ a: 1 }, {}),
		l3: new Proxy(
			{ a: 1 },
			{
				/**
				 * Answers a function of the module's own for one key, so a read of that member runs module code and hands
				 * code out (#632).
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "fn") return trappedAnswer();
					return target[key];
				}
			}
		)
	},

	/**
	 * Mounts a folder under the module's own Proxy member (`data2.deep.l2.mod`).
	 * @param {string} dir - The folder to mount.
	 * @returns {Promise<string>} The mount's module id.
	 */
	async mountUnderProxy(dir) {
		return self.slothlet.api.add("data2.deep.l2.mod", dir);
	},

	/**
	 * Mounts the same folder beside the Proxy member (`data2.deep.mod`).
	 * @param {string} dir - The folder to mount.
	 * @returns {Promise<string>} The mount's module id.
	 */
	async mountBeside(dir) {
		return self.slothlet.api.add("data2.deep.mod", dir);
	},

	/**
	 * Mounts a folder under the Proxy member whose traps answer a function (`data2.deep.l3.fn.mod`).
	 * @param {string} dir - The folder to mount.
	 * @returns {Promise<string>} The mount's module id.
	 */
	async mountUnderTrappedProxy(dir) {
		return self.slothlet.api.add("data2.deep.l3.fn.mod", dir);
	}
};
