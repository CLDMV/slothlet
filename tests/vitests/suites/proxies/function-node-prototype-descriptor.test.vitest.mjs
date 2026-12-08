/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/function-node-prototype-descriptor.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T02:59:53-08:00 (1796727593)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function node describes its `prototype` as the function itself reports it (#657).
 *
 * @description
 * `Object.getOwnPropertyDescriptor` of a function node's `prototype` is what the wrapped function's own is: absent
 * for an arrow and a bound function, read-only for a class, writable for a plain function, and the same for a node
 * sealed or frozen as for the function. Each check runs once on the fixture's module imported as plain JavaScript
 * and once on its api node, and the two answers must be equal, in eager and lazy mode, the async and live runtime,
 * with hooks on and off.
 * @module tests/vitests/suites/proxies/function-node-prototype-descriptor
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_node_prototype_kinds");
const KINDS = ["arrow", "klass", "plain", "bound"];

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

describe("a function node describes its prototype as the function does (#657)", () => {
	let api;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});

	for (const options of matrix) {
		const label = `${options.mode}, ${options.runtime}, hooks ${options.hook ? "on" : "off"}`;
		it(`every kind's own prototype is described as the function reports it (${label})`, async () => {
			const [, plain] = await Promise.all([build(options).then((built) => (api = built)), twin()]);
			expect(describedKinds(api.kinds)).toEqual(describedKinds(plain.kinds));
		});
		for (const close of ["seal", "freeze"]) {
			it(`a class's and a plain function's prototype is described as theirs after ${close} (${label})`, async () => {
				const answers = await closedKinds(options, close);
				api = answers.api;
				expect(answers.node).toEqual(answers.plain);
			});
		}
	}
});
