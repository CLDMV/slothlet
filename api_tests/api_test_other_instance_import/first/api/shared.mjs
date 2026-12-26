/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/first/api/shared.mjs
 *	@Date: 2026-12-07T04:48:21-08:00 (1796647701)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:00:16-08:00 (1796648416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An api file of the first instance's root module that imports the lib file of a module mounted into the
 * same instance.
 * @module api_tests/api_test_other_instance_import/first/api/shared
 */
import { state, bump } from "../../mount/lib/store.mjs";

/**
 * Read the mounted module's store, writing it first when `write` is given.
 * @param {string} [write] - A value to write into the store.
 * @returns {{value: string, counter: number}} The store's state after the write.
 */
export function store(write) {
	if (typeof write === "string") {
		state.value = write;
		bump();
	}
	return { value: state.value, counter: state.counter };
}
