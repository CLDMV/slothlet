/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/function-node-prototype-descriptor.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:52-08:00 (1798581172)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A function node describes its `prototype` as the function does, and a class node as the
 * class-prototype rules record.
 *
 * @description
 * `Object.getOwnPropertyDescriptor` of a function node's `prototype` is what the wrapped function's own is: absent
 * for an arrow and a bound function, writable for a plain function, and the same for a node sealed or frozen as for
 * the function. A class node reports the shape the class-prototype rules in docs/PERMISSIONS.md record —
 * `configurable: true` where the class itself reports `false`, and `writable: true` after `Object.seal` — because
 * the language's proxy invariant holds a non-configurable, non-writable report to one value for every reader, and
 * the node hands each reader its own prototype. Each check runs once on the fixture's module imported as plain
 * JavaScript and once on its api node, in eager and lazy mode, the async and live runtime, with hooks on and off.
 * @module tests/vitests/suites/proxies/function-node-prototype-descriptor
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_node_prototype_kinds");
const KINDS = ["arrow", "klass", "plain", "bound"];

/**
 * What a class node's `prototype` descriptor reports where plain JavaScript's differs. The shape is forced by the
 * proxy invariant: reporting a property non-configurable and non-writable pins what every reader gets to one value,
 * and the node hands each reader its own prototype — the prototype itself or its handle — so the report may not
 * narrow the writability while the function's `prototype` is still writable. Recorded in docs/PERMISSIONS.md, in
 * the class-prototype rules: "The descriptor a class's `prototype` reports through the api differs from plain
 * JavaScript's in one place."
 */
const CLASS_NODE_DOCUMENTED = {
	open: { type: "object", writable: false, enumerable: false, configurable: true, same: true },
	sealed: { type: "object", writable: true, enumerable: false, configurable: false, same: true }
};

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((hook) => ({ mode, runtime, hook })))
);

let twins = 0;

/**
 * A fresh copy of the fixture's module, imported as plain JavaScript.
 * @returns {Promise<object>} Its namespace.
 */
const twin = () => import(`${pathToFileURL(join(FIXTURE, "kinds.mjs")).href}?plain-twin-${++twins}`);

/**
 * Build an instance over the fixture with the kinds loaded.
 * @param {object} options - Instance options.
 * @returns {Promise<object>} The api.
 */
async function build({ mode, runtime, hook }) {
	const api = await slothlet({ base: FIXTURE, silent: true, mode, runtime, hook: { enabled: hook } });
	await api.kinds;
	return api;
}

/**
 * A function's own `prototype` as described, against how a read of it answers: the description's value is the one a
 * read hands, as on the function itself.
 * @param {Function} value - The function, or the node fronting it.
 * @returns {object|string} The description, or `"none"` when there is none.
 */
function describedPrototype(value) {
	const descriptor = Object.getOwnPropertyDescriptor(value, "prototype");
	return descriptor
		? {
				type: typeof descriptor.value,
				writable: descriptor.writable,
				enumerable: descriptor.enumerable,
				configurable: descriptor.configurable,
				same: descriptor.value === value.prototype
			}
		: "none";
}

/**
 * What every kind answers, under its name.
 * @param {object} kinds - The fixture's `kinds`, as the plain module holds it or as the node does.
 * @returns {object} Each kind's answer.
 */
const describedKinds = (kinds) =>
	KINDS.reduce((answers, kind) => {
		answers[kind] = describedPrototype(kinds[kind]);
		return answers;
	}, {});

/**
 * A class's and a plain function's `prototype`, described open, then once closed. The close starts from an open
 * function on both sides, as a sealed function's `prototype` keeps the writability V8 leaves it.
 * @param {object} options - Instance options.
 * @param {string} close - The `Object` method that closes them.
 * @returns {Promise<{plain: object, node: object, api: object}>} What each answered, and the instance.
 */
async function closedKinds(options, close) {
	const [api, plain] = await Promise.all([build(options), twin()]);
	Object[close](plain.kinds.klass);
	Object[close](plain.kinds.plain);
	Object[close](api.kinds.klass);
	Object[close](api.kinds.plain);
	return {
		plain: { klass: describedPrototype(plain.kinds.klass), plain: describedPrototype(plain.kinds.plain) },
		node: { klass: describedPrototype(api.kinds.klass), plain: describedPrototype(api.kinds.plain) },
		api
	};
}

describe("a function node describes its prototype as the function does, a class node as the class-prototype rules record", () => {
	let api;
	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	for (const options of matrix) {
		const label = `${options.mode}, ${options.runtime}, hooks ${options.hook ? "on" : "off"}`;
		it(`every kind but the class describes its prototype as the function does (${label})`, async () => {
			const [, plain] = await Promise.all([build(options).then((built) => (api = built)), twin()]);
			const theirs = describedKinds(plain.kinds);
			// A class node reports the documented shape (docs/PERMISSIONS.md, class-prototype rules); the proxy
			// invariant forces it, so it is not the class's own answer. Everything else is the function's own.
			expect(describedKinds(api.kinds)).toEqual({ ...theirs, klass: CLASS_NODE_DOCUMENTED.open });
		});
		for (const close of ["seal", "freeze"]) {
			it(`a class's and a plain function's prototype is described as theirs after ${close} (${label})`, async () => {
				const answers = await closedKinds(options, close);
				api = answers.api;
				if (close === "seal") {
					// Sealed, the node reports the documented shape again (writable: true where the sealed class
					// itself reports false): the underlying `prototype` is still writable. The plain function's
					// node matches plain JavaScript, as before the close.
					expect(answers.node).toEqual({ klass: CLASS_NODE_DOCUMENTED.sealed, plain: answers.plain.plain });
				} else {
					// Frozen, the underlying `prototype` is non-writable too, and the node reports the frozen
					// shape the class itself does — plain JavaScript's answer on both sides.
					expect(answers.node).toEqual(answers.plain);
				}
			});
		}
	}
});
