/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_cyclic_member_deny/api/reader/reader.mjs
 *	@Date: 2026-12-22T17:00:02-08:00 (1797987602)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T17:07:43-08:00 (1797988063)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads another module's members through `self` and answers each way of looking at them: the read, the listing and the
 * descriptor. It has no rights of its own on the module it reads.
 * @module api_test_2180_cyclic_member_deny.api.reader.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the code (or name) of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * The node a dotted api path reaches, read through `self` one member at a time.
 * @param {string} path - The path.
 * @returns {*} What `self` holds there.
 */
const at = (path) => path.split(".").reduce((node, member) => node[member], self);

/**
 * The node a dotted api path reaches, handed to the caller as the read answers it.
 * @param {string} path - The path.
 * @returns {*} What `self` holds there, or `{ threw }`.
 */
export const viewAt = (path) => answer(() => at(path));

/**
 * Which node of the path a value is the view of: the shortest prefix of the path whose node the value answers as, or
 * `other` when it answers as none of them.
 * @param {*} value - The value.
 * @param {string} path - The path it was read at.
 * @returns {string} The prefix, or `other`.
 */
function refOf(value, path) {
	const parts = path.split(".");
	for (let end = parts.length; end >= 0; end--) {
		let node = self;
		try {
			for (let i = 0; i < end; i++) node = node[parts[i]];
		} catch {
			continue;
		}
		if (node === value) return end === 0 ? "self" : parts.slice(0, end).join(".");
	}
	return "other";
}

/**
 * How a value answers as a read at a dotted api path: what node of the path it is the view of.
 * @param {string} path - The path.
 * @returns {*} `{ ref }`, or `{ threw }`.
 */
export const readAt = (path) => answer(() => ({ ref: refOf(at(path), path) }));

/**
 * Whether the node at a dotted api path holds a member, as `in` answers it.
 * @param {string} path - The path.
 * @param {string} member - The member.
 * @returns {*} The answer, or `{ threw }`.
 */
export const hasAt = (path, member) => answer(() => member in at(path));

/**
 * How the node at a dotted api path is listed.
 * @param {string} path - The path.
 * @returns {*} The member names, or `{ threw }`.
 */
export const keysAt = (path) => answer(() => Object.keys(at(path)));

/**
 * How the node at a dotted api path describes a member.
 * @param {string} path - The path.
 * @param {string} member - The member.
 * @returns {*} `{ described, value }` with what node the value answers as, `null` when there is none, or `{ threw }`.
 */
export const describeAt = (path, member) =>
	answer(() => {
		const descriptor = Reflect.getOwnPropertyDescriptor(at(path), member);
		if (descriptor === undefined) return null;
		return {
			described: true,
			kind: "value" in descriptor ? "value" : "accessor",
			value: refOf(descriptor.value, path)
		};
	});
