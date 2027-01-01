/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/callers/reader.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:00-08:00 (1798824840)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The caller the rules deny `gated.**.secret` to: every serialization of a gated cyclic export
 * runs inside this module, so what the redaction leaves out is decided for this reader. Each leaf serializes the
 * shape one way — plain, through a cycle-breaking replacer, through `toJSON()` called directly, through a spread
 * — and answers the string it gave or the name of the error it threw. The replacer breaks the cycle the way a
 * caller would: an object it has seen already answers "[C]".
 * @module api_test_2050_json_cycle.api.callers.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { Loop, Money } from "../../lib/classes.mjs";

/**
 * A cycle-breaking replacer over a fresh set: the first sight of an object is kept, the next answers "[C]".
 * @returns {(key: string, value: *) => *} The replacer.
 */
const freshBreaker = () => {
	const seen = new Set();
	return (key, value) => {
		if (typeof value === "object" && value !== null) {
			if (seen.has(value)) return "[C]";
			seen.add(value);
		}
		return value;
	};
};

const node = async (shape) => (await self.gated)[shape];

/**
 * `JSON.stringify` of the shape, plain.
 * @param {string} shape - The gated export's name.
 * @returns {Promise<string>} What it gave, or the name of the error it threw.
 */
export const plain = async (shape) => {
	try {
		return JSON.stringify(await node(shape));
	} catch (error) {
		return error instanceof TypeError ? error.message : `threw ${error?.name}`;
	}
};

/**
 * `JSON.stringify` of the shape through the cycle-breaking replacer.
 * @param {string} shape - The gated export's name.
 * @returns {Promise<string>} What it gave, or the name of the error it threw.
 */
export const replacer = async (shape) => {
	try {
		return JSON.stringify(await node(shape), freshBreaker());
	} catch (error) {
		return `threw ${error?.name}`;
	}
};

/**
 * `JSON.stringify` of what the shape's own `toJSON()` gave, through the cycle-breaking replacer.
 * @param {string} shape - The gated export's name.
 * @returns {Promise<string>} What it gave, or the name of the error it threw.
 */
export const toJSONDirect = async (shape) => {
	try {
		return JSON.stringify((await node(shape)).toJSON(), freshBreaker());
	} catch (error) {
		return `threw ${error?.name}`;
	}
};

/**
 * `JSON.stringify` of a spread of the shape, through the cycle-breaking replacer.
 * @param {string} shape - The gated export's name.
 * @returns {Promise<string>} What it gave, or the name of the error it threw.
 */
export const spread = async (shape) => {
	try {
		return JSON.stringify({ ...(await node(shape)) }, freshBreaker());
	} catch (error) {
		return `threw ${error?.name}`;
	}
};

/**
 * `JSON.stringify` of the shape through a replacer that asks each instance for its private field and breaks cycles.
 * @param {string} shape - The gated export's name.
 * @returns {Promise<string>} What it gave, or the name of the error it threw.
 */
export const fields = async (shape) => {
	try {
		const breaker = freshBreaker();
		return JSON.stringify(await node(shape), (key, value) => {
			if (value instanceof Money) return value.format();
			if (value instanceof Loop) return value.read();
			return breaker(key, value);
		});
	} catch (error) {
		return `threw ${error?.name}`;
	}
};
