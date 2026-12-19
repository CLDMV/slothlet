/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1472_object_replace/api/friend/friend.mjs
 *	@Date: 2026-12-18T01:10:03-08:00 (1797585003)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:22:13-08:00 (1797585733)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module the deny rules do not name: it replaces and removes the data objects, through `self` or through the
 * `data` node it kept.
 * @module api_test_1472_object_replace.api.friend.friend
 */

import { self } from "@cldmv/slothlet/runtime";

let held = null;

/** Keep the node the rows write through. */
export function capture() {
	held = self.data;
}

/**
 * Replace one of the data objects with a fresh one.
 * @param {string} name - Which one.
 * @param {boolean} useHeld - Through the node kept before, not through `self`.
 * @returns {string} `accepted` when the write did not throw.
 */
export function swap(name, useHeld = false) {
	const data = useHeld ? held : self.data;
	data[name] = { replaced: true };
	return "accepted";
}

/**
 * Remove one of the data objects.
 * @param {string} name - Which one.
 * @param {boolean} useHeld - Through the node kept before, not through `self`.
 * @returns {string} `accepted` when the write did not throw.
 */
export function drop(name, useHeld = false) {
	const data = useHeld ? held : self.data;
	delete data[name];
	return "accepted";
}
