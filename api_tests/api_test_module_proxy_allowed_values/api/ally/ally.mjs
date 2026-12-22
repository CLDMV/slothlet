/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/api/ally/ally.mjs
 *	@Date: 2026-12-19T20:19:34-08:00 (1797740374)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:51-08:00 (1797740931)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no rule refuses anything, which reads the Proxy nodes before `user` does.
 * @module api_test_module_proxy_allowed_values.api.ally.ally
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
