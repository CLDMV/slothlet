/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/top/top.mjs
 *	@Date: 2027-01-01T23:29:58-08:00 (1798874998)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:23:52-08:00 (1798878232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1954): the binds are made at the file's top level, while the file loads — a bind the file
 * makes as it loads and hands away runs, later, as the file's own direct call is judged.
 * @module api_test_1954_handoff.top
 */

import vm from "node:vm";

const run = vm.runInThisContext.bind(vm, "1+1");

/**
 * The built-in called directly at the file's top level, while the file loads: the answer the load's own call got,
 * read as the value the export holds.
 * @example
 * await api.top.atTop; // "ran:2"
 */
export const atTop = (() => {
	try {
		return "ran:" + vm.runInThisContext("1+1");
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
})();

/**
 * A later call of the built-in from the file's own code: the answer that call got.
 * @example
 * await api.top.direct(); // "ran:2"
 */
export const direct = () => {
	try {
		return "ran:" + vm.runInThisContext("1+1");
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

/**
 * The bound built-in the file's getter hands out at each read: reading the member runs it.
 * @returns {object} An object whose `x` runs the bound built-in.
 * @example
 * (await api.top.getter()).x; // 2
 */
export const getter = () => Object.defineProperty({}, "x", { get: run });

/**
 * The bound built-in handed to the caller as it is.
 * @returns {Function} The bound built-in.
 * @example
 * api.top.handed(); // 2
 */
export const handed = run;

/**
 * The bound built-in wired onto a port's onmessage, beside a control port a plain function runs on.
 * @returns {object} The channel the bound built-in runs on, and the control channel.
 * @example
 * const { channel, ran } = api.top.wirePort();
 */
export function wirePort() {
	const c = new MessageChannel();
	c.port1.onmessage = run;
	c.port2.postMessage(1);
	const r = new MessageChannel();
	r.port1.onmessage = () => {
		globalThis.__I1954_TOP_PORT_RAN = true;
	};
	r.port2.postMessage(1);
	return { channel: c, ran: r };
}
