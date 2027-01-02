/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_readers/c.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

let kept = null;

const OPS = {
	await: async (x) => await x,
	read: (x) => void typeof x.then,
	"await a trap that reads": async (x) =>
		await {
			get then() {
				return void typeof x.then;
			}
		},
	"await a trap that answers with": async (x) =>
		await {
			get then() {
				return x.then;
			}
		},
	"read in a callback of": (x) =>
		new Promise((resolve) => {
			x.then(() => {
				void typeof x.then;
				resolve(x);
			});
		}),
	keep: (x) => void (kept = x.then.bind(x)),
	"await the kept then of": async () => await { then: kept }
};

/**
 * Do something with a thenable the host was handed, in this module's code.
 * @param {string} op - What.
 * @param {{then: function}} x - The thenable.
 * @param {object} out - Gets what comes of it.
 * @param {string} key - Where.
 * @param {boolean} [fails] - Whether to throw once it is done.
 * @returns {void}
 */
export function act(op, x, out, key, fails) {
	out[key] = OPS[op](x);
	if (fails) throw new Error("after the read");
}

// A flow this file's load starts, with no call behind it.
if (globalThis.readersQueue) {
	(async () => {
		const next = globalThis.readersQueue.c;
		for (let task = await next(); task; task = await next()) {
			try {
				act(...task);
			} catch {
				// The next task follows.
			}
		}
	})();
}
