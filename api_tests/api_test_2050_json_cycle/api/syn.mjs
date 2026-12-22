/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/syn.mjs
 *	@Date: 2026-12-22T01:45:51-08:00 (1797932751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T01:45:51-08:00 (1797932751)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file whose exports hold every cycle shape the serializer is asked to walk (#2050): an object that
 * refers back to itself, a two-object ring, an object two levels down that refers back to its root, a function member
 * that holds its holder, a child that points at its parent, and one acyclic value beside them.
 * @module api_test_2050_json_cycle.api.syn
 */

/**
 * The self cycle: the export refers back to itself.
 */
export const x = { secret: 1 };
x.self = x;

const peer = { name: "peer" };
const ring = { name: "ring" };
peer.peer = ring;
ring.peer = peer;

/**
 * The two-object ring: this export's member's member is the export again.
 */
export const ring0 = peer;

/**
 * Two levels down: the export's member's member's member is the export.
 */
export const two = { name: "two" };
two.a = { b: { root: two } };

/**
 * A function member holding the object: the function is a member of the export and holds it.
 */
export const fnHolder = { name: "fn" };
fnHolder.fn = function pick() {
	return "fn";
};
fnHolder.fn.owner = fnHolder;

/**
 * A child pointing at its parent: the export's member's member is the export.
 */
export const child = { name: "child" };
child.a = {};
child.a.me = child;

/**
 * The acyclic value beside them, which serializes exactly as it did.
 */
export const plain = { ok: 1, list: [1, 2], nested: { deep: "v" } };
