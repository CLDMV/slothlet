/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/lib/probe.mjs
 *	@Date: 2026-12-12T07:00:00-08:00 (1797087600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:00:00-08:00 (1797087600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The operations the rows make on a node, kept out of the file the shapes are written in: the code of a shape is
 * then told from the code of the module that probes it by the file it is written in.
 * @module api_test_lifted_objects/lib/probe
 */

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} The answer.
 */
export const attempt = (check) => {
	try {
		return check();
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
};

/**
 * Every operation the rows compare, made on one node.
 * @param {*} node - The node.
 * @returns {Record<string, *>} The answers.
 */
export function probe(node) {
	const out = {};
	out.type = attempt(() => typeof node);
	out.isArray = attempt(() => Array.isArray(node));
	out.keys = attempt(() => Object.keys(node).sort());
	out.in = attempt(() => "token" in node);
	out.read = attempt(() => node.token);
	out.nested = attempt(() => node.nest?.deep?.leaf ?? null);
	out.nestedCall = attempt(() => node.nest?.deep?.call?.() ?? null);
	out.nestedWho = attempt(() => node.nest?.deep?.who?.() ?? null);
	out.getter = attempt(() => node.g ?? null);
	out.setter = attempt(() => {
		if (!("g" in node)) return null;
		node.g = 5;
		return node.x;
	});
	out.call = attempt(() => node.call?.() ?? null);
	out.private = attempt(() => node.peek?.() ?? null);
	out.who = attempt(() => node.who?.() ?? null);
	out.ctx = attempt(() => node.ctx?.() ?? null);
	out.reads = attempt(() => node.reads?.() ?? null);
	out.descriptor = attempt(() => {
		const d = Object.getOwnPropertyDescriptor(node, "token");
		return d === undefined ? "none" : "value" in d ? "data" : "accessor";
	});
	out.write = attempt(() => {
		node.w = 1;
		return node.w ?? null;
	});
	out.remove = attempt(() => {
		delete node.w;
		return "w" in node;
	});
	out.identity = attempt(() => node === node);
	return out;
}
