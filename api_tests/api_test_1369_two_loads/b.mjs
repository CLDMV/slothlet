/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_two_loads/b.mjs
 *	@Date: 2026-12-25T11:33:58-08:00 (1798227238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:33:58-08:00 (1798227238)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const ask = () => {
	try {
		return self.c.whoami();
	} catch (error) {
		return error.code;
	}
};

/** @returns {{then: function}} A thenable whose `then` asks who it is from a microtask it queues. */
export function microtaskThen() {
	return {
		then(resolve) {
			queueMicrotask(() => resolve(ask()));
		}
	};
}

/**
 * Keep a function of this file where the host can run it.
 * @returns {void}
 */
export function keep() {
	globalThis.twoLoadKept = (resolve) => {
		queueMicrotask(() => resolve(ask()));
	};
}

/** @returns {{then: function}} A thenable whose `then` queues a callback that asks `d.vault` who is calling. */
export function vaultThen() {
	return {
		then(resolve) {
			queueMicrotask(() => {
				resolve(self.d.vault.whoami());
				globalThis.vaultAsked?.();
			});
		}
	};
}
