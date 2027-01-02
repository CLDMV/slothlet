/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/hand.mjs
 *	@Date: 2026-12-30T15:00:00-08:00 (1798671600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:50:21-08:00 (1798883421)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that hands a guarded built-in to something that calls it later (#1954).
 * @module api_test_1954_handoff.api.hand
 */
import { registerHooks } from "node:module";
import { MessageChannel } from "node:worker_threads";
import vm from "node:vm";

/**
 * The bound built-in the module hands out: a `bind` of `registerHooks`, made by this module's code, which the caller
 * of `registerHooks` needs the loader capability to make.
 * @returns {Function} The bound built-in.
 * @example
 * hand.bound(); // the bound built-in
 */
export function bound() {
	return registerHooks.bind(null, {});
}

/**
 * The `Function` built-in bound to code, the same hand-off for a capability whose call's result says plainly whether
 * it ran: the host calling the bound `Function` compiles the code.
 * @returns {Function} The bound `Function`.
 * @example
 * hand.codeBound(); // the bound Function
 */
export function codeBound() {
	return Function.bind(null, "return 1");
}

/**
 * The module's own bound `vm.Script` class, handed to the caller: constructing it later has no module code on the
 * stack, so the construct is judged the way this module's direct construct would be.
 * @returns {Function} The bound script class.
 * @example
 * hand.script(); // the bound vm.Script
 */
export function script() {
	return vm.Script.bind(null, "1+1");
}

/**
 * The module constructing a class it bound itself, inside its own call: the construct runs with this module's code on
 * the stack.
 * @returns {number} What the constructed script answers.
 * @example
 * hand.newConstruct(); // 2
 */
export function newConstruct() {
	const S = vm.Script.bind(null, "1+1");
	return new S().runInThisContext();
}

/**
 * A getter carrying the bound `Function`, on an object the host reads.
 * @returns {object} The object with the getter.
 * @example
 * hand.codeGetterObject(); // { x: [getter] }
 */
export function codeGetterObject() {
	const f = Function.bind(null, "return 1");
	return Object.defineProperty({}, "x", { get: f });
}

/**
 * A getter carrying the bound built-in, on an object the host reads.
 * @returns {object} The object with the getter.
 * @example
 * hand.getterObject(); // { x: [getter] }
 */
export function getterObject() {
	const f = registerHooks.bind(null, {});
	return Object.defineProperty({}, "x", { get: f });
}

/**
 * The issue's first recipe, wired from the module's own code: the module makes the channel, hands the bound built-in
 * to the port, and posts. What the port runs later carries no module code on the stack.
 * @returns {object} The channel, kept alive by the caller.
 * @example
 * hand.wirePort(); // the channel, onmessage set
 */
export function wirePort() {
	const f = registerHooks.bind(null, {});
	const c = new MessageChannel();
	c.port1.onmessage = f;
	c.port2.postMessage(1);
	const r = new MessageChannel();
	r.port1.onmessage = () => {
		globalThis.__I1954_PORT_RAN = true;
	};
	r.port2.postMessage(1);
	return { channel: c, ran: r };
}

/**
 * The module's own direct call, for the control row: refused, the loader capability is not opened for this module.
 * @returns {string} What the call gave.
 * @example
 * hand.direct(); // "refused:PERMISSION_CAPABILITY_REFUSED"
 */
export function direct() {
	try {
		registerHooks({});
		return "ran";
	} catch (error) {
		return `refused:${error?.code ?? error?.message ?? error}`;
	}
}
