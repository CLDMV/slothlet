/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/b/ops.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T02:14:11-08:00 (1798884851)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the rows run their reads and writes through. Each operation is named once in {@link OPS} and takes the
 * shared value by one of the three routes the rows cover - through `self`, taken with `give.take`, or handed in as an
 * argument; the fourth route, a host callback, the rows run with `go`. The value is looked up on `self[top]`, where
 * `top` names the path the reading module sits at (`v` or `w`), so one instance can read at `v` while another reads
 * at `w` (#2733).
 * @module api_test_2733_view_per_instance/b/ops
 */
import { self } from "@cldmv/slothlet/runtime";

/** The operations the rows run, by name: the reads answer what the member holds, the writes change it. */
const OPS = {
	bufRead: (v) => v.toString(),
	dateRead: (v) => v.getTime(),
	mapRead: (v) => v.get("a"),
	mapEntry: (v) => v.get("o"),
	taRead: (v) => v.at(0),
	bufWrite: (v) => {
		v.extra = 1;
		return "done";
	},
	dateWrite: (v) => (v.setTime(5), "done"),
	mapWrite: (v) => (v.set("n", 1), "done"),
	taWrite: (v) => (v.fill(7), "done"),
	instBump: (v) => String(v.bump()),
	clsZZ: (v) => String((v.prototype.zz = 1)),
	clsTag: (v) => String((v.prototype.bump.tag = 1)),
	hidZZ: (v) => String((Object.getPrototypeOf(v).zz = 1)),
	protoSame: (v) => String(v === globalThis.__s.clsProto),
	protoZZ: (v) => String((v.zz = 1))
};

/**
 * Run a host callback of the row's own: the call runs as the module's, so the reads and writes the callback makes are
 * held to the module's rules.
 * @param {function(): *} fn - The callback.
 * @returns {*} What the callback answered.
 */
export const go = (fn) => fn();

/**
 * Take a member of `self[top].data` and run one operation on it, through `self`.
 * @param {string} op - The operation.
 * @param {string} k - The member.
 * @param {string} top - The path the reading module sits at.
 * @returns {Promise<*>} What the operation answered.
 */
export const viaSelf = async (op, k, top) => OPS[op](self[top].data[k]);

/**
 * Take a value with `give.take` and run one operation on it.
 * @param {string} op - The operation.
 * @param {string} k - The key.
 * @param {string} top - The path the reading module sits at.
 * @returns {Promise<*>} What the operation answered.
 */
export const viaTake = async (op, k, top) => OPS[op](await self[top].give.take(k));

/**
 * Run one operation on the value the row hands in, as an argument.
 * @param {*} v - The value.
 * @param {string} op - The operation.
 * @returns {*} What the operation answered.
 */
export const viaArg = (v, op) => OPS[op](v);

/**
 * Read the same member of `self[top].data` twice and compare the two values, so a row can pin that one instance hands
 * the same view out for the same member it reads twice (#2733, the guard rows).
 * @param {string} top - The path the reading module sits at.
 * @param {string} k - The member.
 * @returns {Promise<boolean>} Whether the two reads answered the same value.
 */
export const sameSelf = async (top, k) => self[top].data[k] === self[top].data[k];
