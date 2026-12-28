/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/d.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Have `c` run a function of this module's that sets a timer, whose callback starts a flow and lets go of it: the call
 * that starts the flow is this module's, with `c` as its ceiling.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function letGoThroughC(op, route) {
	globalThis.awaiterStarted = new Promise((resolve) => {
		self.c.runs(() => {
			setTimeout(() => {
				(async () => {
					await null;
					return await self.b.give(op, route);
				})().then(resolve, (error) => resolve(error.code));
			}, 0);
		});
	});
}

/**
 * Have another module run a function of this module's, which sets a callback that starts a flow and lets go of it.
 * @param {"runs"|"passOn"} to - Whether `c` runs the function itself or hands it on to `e`.
 * @param {"timer"|"microtask"|"listener"|"then"|"at once"} how - What the function sets.
 * @returns {void}
 */
export function handOver(to, how) {
	globalThis.awaiterStarted = new Promise((resolve) => {
		const flow = () => {
			(async () => {
				await null;
				return await self.b.give("read", "direct");
			})().then(resolve, (error) => resolve(error.code));
		};
		self.c[to](() => {
			if (how === "timer") setTimeout(flow, 0);
			else if (how === "microtask") queueMicrotask(flow);
			else if (how === "then") Promise.resolve().then(flow);
			else if (how === "listener") {
				globalThis.awaiterEmitter = new EventEmitter();
				globalThis.awaiterEmitter.once("go", flow);
			} else flow();
		});
	});
}
