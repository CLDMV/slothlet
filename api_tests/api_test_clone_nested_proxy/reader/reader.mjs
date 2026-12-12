/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_clone_nested_proxy/reader/reader.mjs
 *	@Date: 2026-11-30T08:12:55-08:00 (1796055175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T08:48:04-08:00 (1796057284)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Clones what it reads of the owner's through `self`.
 * @module api_test_clone_nested_proxy.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * What cloning one of the owner's members gives: the copy, or the name of the error thrown.
 * @param {string} key - The owner's member.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
export function cloneOf(key) {
	try {
		return { copy: structuredClone(self.owner[key]) };
	} catch (error) {
		return { error: error.name };
	}
}
