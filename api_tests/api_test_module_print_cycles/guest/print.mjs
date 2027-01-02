/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_print_cycles/guest/print.mjs
 *	@Date: 2026-12-23T11:53:52-08:00 (1798055632)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:53:52-08:00 (1798055632)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that prints values of the api, the way module code logs one.
 * @module api_test_module_print_cycles.guest.print
 */

import assert from "node:assert";
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

const reach = async (path) => {
	let node = self;
	for (const key of path === "" ? [] : path.split(".")) node = await node[key];
	return node;
};

/**
 * Print the value at `path`.
 * @param {string} path - Dotted path below `self`; empty for the api root.
 * @param {object} [options] - Options for `util.inspect`.
 * @returns {Promise<string>} The text.
 */
export const inspect = async (path, options) => String(util.inspect(await reach(path), options));

/**
 * Print the value at `path` inside runs opened one in the other.
 * @param {string} path - Dotted path below `self`.
 * @param {object} options - Options for `util.inspect`.
 * @param {Array<string>} isolations - Each run's isolation, outermost first.
 * @returns {Promise<string>} The text.
 */
export const run = async (path, options, isolations) =>
	isolations.length === 0
		? inspect(path, options)
		: self.slothlet.context.run.self({ isolation: isolations[0] }, () => run(path, options, isolations.slice(1)));

/**
 * Print the value at `path` from inside another value's own inspect hook, before and after the text of that hook.
 * @param {string} path - Dotted path below `self`.
 * @returns {Promise<{outer: string, inner: string}>} Both texts.
 */
export const within = async (path) => {
	const node = await reach(path);
	let inner;
	const asks = {
		[util.inspect.custom]() {
			inner = String(util.inspect(node, { depth: null }));
			return "asked";
		}
	};
	return { outer: String(util.inspect([node, asks, node], { depth: null })), inner };
};

/**
 * What the value's inspect hook gives a module that calls it by hand with the function Node hands a hook.
 * @param {string} path - Dotted path below `self`.
 * @returns {Promise<{keys: number, text: string}>} The keys found on the answer, and the answer printed.
 */
export const byhand = async (path) => {
	const node = await reach(path);
	let own;
	util.inspect({ [util.inspect.custom]: (depth, options, inspect) => ((own = inspect), "") });
	const answer = node[util.inspect.custom](2, {}, own);
	return {
		keys: typeof answer === "string" ? 0 : Reflect.ownKeys(answer).length,
		hook: typeof answer === "string" ? "undefined" : typeof answer[util.inspect.custom],
		text: String(util.inspect(answer))
	};
};

/**
 * The message `assert.deepStrictEqual` gives for the value at `path` against another.
 * @param {string} path - Dotted path below `self`.
 * @returns {Promise<string>} The message.
 */
export const differs = async (path) => {
	const node = await reach(path);
	try {
		assert.deepStrictEqual(node, { other: true });
	} catch (error) {
		return error.message;
	}
	return "equal";
};

/**
 * Print the value at `path` with Node's own console.
 * @param {string} path - Dotted path below `self`.
 * @returns {Promise<string>} What was written.
 */
export const log = async (path) => util.format(await reach(path));
