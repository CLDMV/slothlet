/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_936_borrow_host/api/data/data.mjs
 *	@Date: 2026-12-30T11:09:56-08:00 (1798657796)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:29-08:00 (1798824869)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The data module of the borrowed-key host-read fixture (#936): built-in data a run borrows
 * the top-level key of, and the module's own reference for a push the host must see.
 */

import { self } from "@cldmv/slothlet/runtime";

const raw = {
	list: [1, 2, 3],
	map: new Map([
		["a", 1],
		["b", 2]
	])
};

export const list = raw.list;
export const map = raw.map;

/** The module's own read of the Map, through `self`. */
export function ownMap() {
	return self.data.map;
}

/** The module's own read of its array's length. */
export function ownListLength() {
	return raw.list.length;
}

/** The module pushes to its own array through its own reference, and answers the length it made. */
export function pushOne(value) {
	raw.list.push(value);
	return raw.list.length;
}

/** The module's own array object, for identity checks. */
export function rawList() {
	return raw.list;
}
