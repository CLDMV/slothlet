/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2168_descriptor_read/api/reader.mjs
 *	@Date: 2026-12-22T08:58:31-08:00 (1797958711)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:50:49-08:00 (1797976249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file the rows read a member's node from: it compares the descriptor and the read of the node, and its listings.
 * @module api_test_2168_descriptor_read.api.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Whether the descriptor the member's node reports and the read of the member hand the reader the same object, the
 * descriptor asked first and the read asked first, for the function member and the data member; and whether every
 * descriptor the node reports, and every pair `Object.entries()` and `Object.values()` hand, is the object the same
 * read hands, so a listing of the node walks one view per member, as a read does.
 * @returns {Record<string, boolean>} What each comparison gave.
 */
export function cmpViews() {
	const row = {};
	for (const [name, node] of [
		["fn", self.things.x.conn],
		["data", self.things.d.conn]
	]) {
		row[name + "Descriptor"] = Object.getOwnPropertyDescriptor(node, "self").value === node.self;
		row[name + "DescriptorReadFirst"] = node.self === Object.getOwnPropertyDescriptor(node, "self").value;
		const descriptors = Object.getOwnPropertyDescriptors(node);
		row[name + "Descriptors"] = Reflect.ownKeys(descriptors).every((key) => descriptors[key].value === node[key]);
		row[name + "Entries"] = Object.entries(node).every(([key, value]) => value === node[key]);
		row[name + "Values"] = Object.values(node).every((value, index) => value === node[Object.keys(node)[index]]);
	}
	return row;
}

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
