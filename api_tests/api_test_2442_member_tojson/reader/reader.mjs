/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2442_member_tojson/reader/reader.mjs
 *	@Date: 2026-12-26T10:49:24-08:00 (1798310964)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:28-08:00 (1798824868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The reader module: it may read and call `owner.**` and is denied `vault.**` (#2442). It serializes what the
 * owner holds and reports the outcome of each read.
 * @module api_test_2442_member_tojson.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * One outcome: the JSON text, or the error thrown.
 * @param {Function} run - The read to serialize.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
function outcome(run) {
	try {
		return { text: JSON.stringify(run()) };
	} catch (error) {
		return { error: error?.name ?? "unknown", message: error?.message ?? String(error) };
	}
}

/**
 * `JSON.stringify(self.owner.o)`: the object member's `toJSON` runs for the reader.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
export function member() {
	return outcome(() => self.owner.o);
}

/**
 * `JSON.stringify(self.owner.list)`: the array element's `toJSON` runs for the reader.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
export function element() {
	return outcome(() => self.owner.list);
}

/**
 * `JSON.stringify(self.owner.direct)`: a value with its own `toJSON` serializes for the reader.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
export function ownToJSON() {
	return outcome(() => self.owner.direct);
}

/**
 * The object member's `toJSON` called by name from the reader.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
export function callMemberToJSON() {
	return outcome(() => self.owner.o.m.toJSON());
}
