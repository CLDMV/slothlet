/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_nested_run_setter/lib/ops.mjs
 *	@Date: 2026-12-12T00:10:00-08:00 (1797063000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:10:00-08:00 (1797063000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reads and writes the rows make on an object holding accessors, each answering a value or a coded error.
 * @module api_test_nested_run_setter/lib/ops
 */

const S = Symbol.for("receiver.x");
const attempt = (check) => {
	try {
		return check();
	} catch (error) {
		return "ERR " + (error.code ?? error.constructor.name);
	}
};
const MEMBERS = { mod: ["gx", "sx"], host: ["hosted", "hosted"], sym: [S, S] };

/**
 * Define the host's accessor `hosted` on an object.
 * @param {object} o - The object.
 * @returns {object} The object.
 */
export const hosted = (o) =>
	Object.defineProperty(o, "hosted", {
		get() {
			return this.x;
		},
		set(v) {
			this.x = v;
		},
		enumerable: true,
		configurable: true
	});

/**
 * Write `x`, read the accessor, write through its setter, then read `x` and the accessor again.
 * @param {object} o - The object.
 * @param {string} member - `mod`, `host` or `sym`.
 * @param {number|null} x - What to write to `x` first, or null for nothing.
 * @returns {Array<*>} The answers.
 */
export function ops(o, member, x) {
	const [get, set] = MEMBERS[member];
	const out = [];
	if (x !== null) out.push(attempt(() => ((o.x = x), o.x)));
	out.push(attempt(() => o[get]));
	out.push(attempt(() => ((o[set] = 12), "set")));
	out.push(
		attempt(() => o.x),
		attempt(() => o[get])
	);
	return out;
}

/**
 * Write `x`.
 * @param {object} o - The object.
 * @param {number} x - The value.
 * @returns {*} What `x` reads after.
 */
export const set = (o, x) => attempt(() => ((o.x = x), o.x));

/**
 * Read `x` only.
 * @param {object} o - The object.
 * @returns {*} What `x` reads.
 */
export const getx = (o) => attempt(() => o.x);

/**
 * Read `x` and the module's getter.
 * @param {object} o - The object.
 * @returns {Array<*>} The answers.
 */
export const st = (o) => [attempt(() => o.x), attempt(() => o.gx)];
