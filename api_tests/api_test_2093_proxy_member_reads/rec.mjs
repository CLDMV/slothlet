/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/rec.mjs
 *	@Date: 2026-12-22T14:59:59-08:00 (1797980399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:09:29-08:00 (1797984569)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The recording helper the Proxy fixture and the rows share: every trap of a Proxy made here logs
 * `{ phase, trap, key }` while `REC.on`, tagged with `REC.phase`, and forwards with `Reflect`, so a row reads the
 * traps an operation ran off `REC.log`.
 * @module api_test_2093_proxy_member_reads/rec
 */

/** The recorder the fixture's handler and the rows share; `log` holds what was recorded since it was last spliced. */
export const REC = (globalThis.REC ??= { on: false, phase: "", log: [] });

/** Every trap a Proxy has. */
const TRAPS = [
	"get",
	"set",
	"has",
	"deleteProperty",
	"ownKeys",
	"getOwnPropertyDescriptor",
	"defineProperty",
	"getPrototypeOf",
	"setPrototypeOf",
	"isExtensible",
	"preventExtensions",
	"apply",
	"construct"
];

/**
 * Whether the recorder also captures a stack per `get:a` ask, for tracing where a read comes from (#2093).
 * @type {boolean}
 */
REC.stackOn = false;
/** The stacks captured while {@link REC.stackOn}. */
REC.stacks = [];

/** A key as the log names it: a symbol as its description, anything else as it is. */
const keyOf = (key) => (typeof key === "symbol" ? key.toString() : key);

/**
 * Make a Proxy over `target` whose every trap logs what it was asked while `REC.on`, then forwards.
 * @param {object} target - The target.
 * @returns {Proxy} The recording Proxy.
 */
export const makeRec = (target) => {
	const handler = {};
	for (const trap of TRAPS) {
		handler[trap] = (...asked) => {
			if (REC.on) {
				const key =
					trap === "get" ||
					trap === "set" ||
					trap === "has" ||
					trap === "deleteProperty" ||
					trap === "getOwnPropertyDescriptor" ||
					trap === "defineProperty"
						? keyOf(asked[1])
						: "";
				REC.log.push({ phase: REC.phase, trap, key });
				if (trap === "get" && key === "a" && REC.stackOn) REC.stacks.push(new Error().stack);
			}
			return Reflect[trap](...asked);
		};
	}
	return new Proxy(target, handler);
};

/** The target the fixture's Proxy stands over, and the plain twin stands over the same one. */
export const target = () => ({ box: { s: "SECRET" }, a: 1 });
