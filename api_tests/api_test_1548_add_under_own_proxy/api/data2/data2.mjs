/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1548_add_under_own_proxy/api/data2/data2.mjs
 *	@Date: 2026-12-18T08:06:30-08:00 (1797609990)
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
 * The module of the #1548 repro: its export holds members whose values are the module's own Proxies,
 * and five mounts it performs from its own code — one under a plain Proxy member, one beside it, one
 * under a Proxy member whose traps answer a function of the module's own, and two under Proxy members
 * whose traps reach the secret module from the read the mount's walk makes: one by a call, one by a
 * read that runs a getter.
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
		),
		l4: new Proxy(
			{ a: 1 },
			{
				/**
				 * Calls the secret module for the read a mount under this Proxy descends to (`mod`), so the add's own
				 * walk runs a cross-module call of the module's own while it walks. Only that key triggers the call: the
				 * module's materialization and the mount's collision probe read the Proxy's own members, and a read of
				 * `mod` is made by nothing but the walk down to the mount and a reader of a landed mount.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod") void self.secret.peek();
					return target[key];
				}
			}
		),
		l5: new Proxy(
			{ a: 1 },
			{
				/**
				 * Reads the secret module's getter for the read a mount under this Proxy descends to (`mod`), so the
				 * add's own walk runs a read of another module's node that runs that module's code while it walks. Only
				 * that key triggers the read, for the same reason `l4`'s trap calls only for it.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod") void self.secret.vault.acc;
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
	},

	/**
	 * Mounts a folder under the Proxy member whose trap calls the secret module (`data2.deep.l4.mod`).
	 * @param {string} dir - The folder to mount.
	 * @returns {Promise<string>} The mount's module id.
	 */
	async mountUnderCallingProxy(dir) {
		return self.slothlet.api.add("data2.deep.l4.mod", dir);
	},

	/**
	 * Mounts a folder under the Proxy member whose trap reads the secret module's getter (`data2.deep.l5.mod`).
	 * @param {string} dir - The folder to mount.
	 * @returns {Promise<string>} The mount's module id.
	 */
	async mountUnderGetterProxy(dir) {
		return self.slothlet.api.add("data2.deep.l5.mod", dir);
	}
};
