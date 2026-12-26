/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/member-descriptor-read-identity.test.vitest.mjs
 *	@Date: 2026-12-22T09:05:00-08:00 (1797959100)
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
 * @fileoverview A member's descriptor from a file hands the reader the same view its read does (#2168).
 *
 * @description
 * Fixture `api_test_2168_descriptor_read`:
 * ```
 * api/things.mjs  x = { conn: { open: () => "done" } }; x.conn.self = x.conn; d = { conn: { open: 1 } }; d.conn.self = d.conn
 * api/reader.mjs  cmpViews(): the descriptor and the read of the member's node hand the same object, both ways round,
 *                 and so does every listing of the node
 * ```
 * A listing of a member's node reads it by parts — a descriptor here, a read there — and plain
 * JavaScript hands the same object either way: `Object.getOwnPropertyDescriptor(node, "self").value` is the object
 * `node.self` hands, and every listing of the node (`Object.getOwnPropertyDescriptors`, `Object.entries`,
 * `Object.values`) walks the objects its reads hand. With permissions on the member's node is held to the reader as a
 * captured view, and the view's descriptor handed the wrapper the node holds while its read handed the reader's cached
 * view of it, so a reader holding one against the other saw two objects for one member. The descriptor hands its value
 * through the read's own hand-out, so both paths hand the same object, for the function member as for the data one, in
 * every config (eager/lazy, async/live, permissions off and on), on a fresh instance each.
 *
 * @module tests/vitests/suites/permissions/member-descriptor-read-identity
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2168_descriptor_read/api");

const MATRIX = [];
for (const permissions of [false, true])
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"])
			MATRIX.push({ name: `${mode}/${runtime} permissions ${permissions ? "on" : "off"}`, permissions, mode, runtime });

describe("Permissions > a member's descriptor and its read hand the reader the same view", () => {
	it.each(MATRIX)("$name hands one view from the descriptor and from the read, fn and data", async (config) => {
		const { slothlet } = await import("@cldmv/slothlet");
		const api = await slothlet({
			base: DIR,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.permissions ? { permissions: { policy: "allow" } } : {})
		});
		const row = await api.reader.cmpViews();
		for (const key of Reflect.ownKeys(row)) expect(row[key]).toBe(true);
	});
});
