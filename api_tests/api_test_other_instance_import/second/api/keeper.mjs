/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/second/api/keeper.mjs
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
 * @fileoverview An api file of the second instance: reads and writes its own lib file's state.
 * @module api_tests/api_test_other_instance_import/second/api/keeper
 */
import { state, bump } from "../lib/store.mjs";
import { instance } from "@cldmv/slothlet/runtime";

/**
 * The instance this file belongs to.
 * @returns {string} Its ID.
 */
export function id() {
	return instance.id;
}

/**
 * Read this instance's store, writing it first when `write` is given.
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
