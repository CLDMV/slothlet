/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/api/user/user.mjs
 *	@Date: 2026-12-19T20:19:34-08:00 (1797740374)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:44:51-08:00 (1797749091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that reads the Proxy nodes, so the rules' caller (`user.**`) matches it.
 * @module api_test_module_proxy_allowed_values.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";
import { READS } from "../../lib/probe.mjs";
import { counts } from "../../lib/shapes.mjs";

/**
 * Make a read of a node.
 * @param {string} name - The node.
 * @param {string} which - A key of READS.
 * @returns {Promise<*>} What the read answers, or the error's code.
 */
export async function read(name, which) {
	try {
		const node = await self[name];
		return READS[which](node, () => counts[name]);
	} catch (error) {
		return `error:${error.code ?? error.constructor.name}`;
	}
}

/**
 * Make a read of a node inside a run this module opens.
 * @param {string} isolation - "partial" or "full".
 * @param {string} name - The node.
 * @param {string} which - A key of READS.
 * @returns {Promise<*>} What the read answers.
 */
export async function inRun(isolation, name, which) {
	return self.slothlet.context.scope({ context: {}, isolation, fn: () => read(name, which) });
}

/**
 * Serialize a node, outside a run or in a run this module opens.
 * @param {string} name - The node.
 * @param {string|null} isolation - "partial", "full", or null for outside a run.
 * @returns {Promise<string>} What `JSON.stringify` answers.
 */
export async function serialize(name, isolation) {
	const read = async () => JSON.stringify(await self[name]);
	return isolation === null ? read() : self.slothlet.context.scope({ context: {}, isolation, fn: read });
}

/**
 * Read `o.deep.x` of a node many times in one go, outside a run or in a run this module opens, asking `probe` for the
 * heap halfway and at the end, so what the reads keep while the loop runs is measured before it returns.
 * @param {string} name - The node.
 * @param {number} count - How many reads.
 * @param {string|null} isolation - "partial", "full", or null for outside a run.
 * @param {function(): number} probe - Answers the heap in use after a collection.
 * @returns {Promise<{read: *, heap: number[]}>} The last read and the two heap figures.
 */
export async function readMany(name, count, isolation, probe) {
	const loop = async () => {
		const node = await self[name];
		const heap = [];
		let read;
		for (let index = 1; index <= count; index++) {
			read = node.o.deep.x;
			if (index === count / 2 || index === count) heap.push(probe());
		}
		return { read, heap };
	};
	return isolation === null ? loop() : self.slothlet.context.scope({ context: {}, isolation, fn: loop });
}
