/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/reader.mjs
 *	@Date: 2026-12-22T14:59:59-08:00 (1797980399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T22:55:47-08:00 (1798008947)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows read through: runs one operation on the module's own Proxy and reports what it
 * answered (#2093).
 * @module api_test_2093_proxy_member_reads/api/reader
 */

import { self } from "@cldmv/slothlet/runtime";
import { OPS } from "../ops.mjs";
import { REC } from "../rec.mjs";

/**
 * Run one operation on the module's own Proxy. The Proxy is acquired with the recorder on, tagged `acquire`, so the
 * load's asks stay out of the row's trap list; the operation itself is tagged `op`.
 * @param {string} name - The operation.
 * @returns {Promise<*>} What the operation answered.
 */
export async function opNode(name, op, runner) {
	REC.on = false;
	const n = self[name];
	REC.phase = "op";
	REC.on = true;
	try {
		return runner !== undefined ? runner(n) : await OPS[op](n);
	} finally {
		REC.on = false;
	}
}

/**
 * List a member's keys as module code reading through `self` does. Awaited, so the caller resolves as this module,
 * as any read the module makes after its own await does (#2093).
 * @param {string} name - The member listed.
 * @returns {Promise<string>} The keys, joined with commas.
 */
export async function opKeys(name) {
	const n = self[name];
	return Object.keys(n).join(",");
}

const KEPT = new Map();

/**
 * Keep the module's view of a node across later operations, so a host change between them reaches a view the module
 * holds (a captured view over its shadow) (#2093).
 * @param {string} name - The member kept.
 * @returns {Promise<string>} What the keep answered.
 */
export async function keep(name) {
	REC.on = false;
	const n = self[name];
	KEPT.set(name, n);
	return "kept";
}

/**
 * Run one operation on a view the module kept (see {@link keep}).
 * @param {string} name - The member kept.
 * @param {string} op - The operation.
 * @returns {Promise<*>} What the operation answered.
 */
export async function useKept(name, op) {
	const n = KEPT.get(name);
	return await OPS[op](n);
}

/**
 * Run `n` `in` checks on a member and return the microseconds the loop took, so the cost of `in` is measured inside
 * module code (#2093).
 * @param {string} name - The member checked.
 * @param {number} n - How many checks.
 * @returns {Promise<number>} The microseconds per check.
 */
export async function benchIn(name, n) {
	const node = self[name];
	for (let i = 0; i < n; i++) if ("a" in node);
	const start = process.hrtime.bigint();
	let hits = 0;
	for (let i = 0; i < n; i++) if ("a" in node) hits++;
	const end = process.hrtime.bigint();
	return (Number(end - start) + (hits === -1 ? 1 : 0)) / 1000 / n;
}

/**
 * Ask a descriptor of a member through a scoped `self` view the module opens itself, so the view acts for the
 * module while the run it opens holds it (#2093).
 * @param {string} name - The member asked.
 * @param {string} op - The operation run on the view's member.
 * @returns {Promise<*>} What the operation answered.
 */
export async function opScopedSelf(name, op) {
	return self.slothlet.context.scope({ context: {}, self: true, fn: (v) => OPS[op](v[name]) });
}

export async function op(name) {
	REC.phase = "acquire";
	REC.on = true;
	const n = self.rpx;
	REC.phase = "op";
	try {
		return await OPS[name](n);
	} finally {
		REC.on = false;
	}
}
