/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_callers/m/f.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:54:32-08:00 (1797656072)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaves of one file that call each other through a function of the file that is no export: a getter, a setter or
 * a getter that wraps the call, of an object a leaf returns, calls `L2`, which calls `h`, which calls `L1`, which reads the
 * secret. Whose code that is has to name every leaf on the way out, the leaf the object came from included.
 * @module api_test_self_in_host_run_callers/m/f
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read the secret.
 * @returns {string} What it is.
 */
export function L1() {
	return self.vault.v.secret();
}

/**
 * A function of the file that is no export.
 * @returns {string} The secret.
 */
const h = () => L1();

/**
 * Call the function of the file.
 * @returns {string} The secret.
 */
export function L2() {
	return h();
}

/**
 * Make an object whose getter calls `L2`.
 * @returns {{x: string}} The object.
 */
export function L3get() {
	return {
		get x() {
			return L2();
		}
	};
}

/**
 * Make an object whose setter calls `L2`.
 * @returns {{x: string}} The object.
 */
export function L3set() {
	return {
		set x(value) {
			globalThis.__callersRead = L2();
		}
	};
}

/**
 * Make an object whose getter wraps the call of `L2`.
 * @returns {{x: string}} The object.
 */
export function L3get2() {
	return {
		get x() {
			return [L2()][0];
		}
	};
}
