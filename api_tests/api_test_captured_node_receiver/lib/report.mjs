/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_captured_node_receiver/lib/report.mjs
 *	@Date: 2026-12-12T04:53:30+00:00 (1797051210)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T20:53:30-08:00 (1797051210)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an object answers through objects that inherit from it (#1278). The rows run the same code on a node
 * and on a plain object with the node's members, so the plain object's answers are the expected ones.
 * @module api_test_captured_node_receiver.lib.report
 */

/**
 * Change `obj`, then read and write it through objects that inherit from it.
 * @param {object} obj - The object the heirs inherit from: `{ x, get gx, set sx, get me, an accessor for `x` under a symbol and under `hosted` }`.
 * @param {number} x - What `obj.x` is set to first.
 * @returns {object} What each step answered.
 */
export function report(obj, x) {
	obj.x = x;
	const answers = {};
	const own = (heir) => [Object.hasOwn(heir, "x"), heir.x, heir.gx, obj.x];

	answers.untouched = own(Object.create(obj));

	const written = Object.create(obj);
	written.x = 5;
	answers.written = own(written);

	const set = Object.create(obj);
	set.sx = 3;
	answers.set = [...own(set), Object.hasOwn(set, "sx")];

	const defined = Object.create(obj);
	Object.defineProperty(defined, "x", { value: 71, writable: true, enumerable: true, configurable: true });
	answers.defined = own(defined);

	const added = Object.create(obj);
	added.extra = 1;
	answers.added = [Object.hasOwn(added, "extra"), "extra" in added, "extra" in obj, "gx" in added];

	const receiver = { x: 99 };
	answers.reflected = [
		Reflect.get(obj, "gx", receiver),
		Reflect.get(obj, "x", receiver),
		Reflect.set(obj, "sx", 98, receiver),
		receiver.x,
		Reflect.set(obj, "x", 97, receiver),
		receiver.x,
		obj.x
	];

	// What the object is given here decides an heir's reads and writes from here on.
	Object.defineProperty(obj, "late", {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	});
	const symbol = Symbol.for("receiver.x");
	const keyed = Object.create(obj);
	const keyedBefore = keyed[symbol];
	keyed[symbol] = 6;
	answers.keyed = [keyedBefore, keyed[symbol], Object.hasOwn(keyed, symbol), ...own(keyed), keyed.me === keyed];

	const hosted = Object.create(obj);
	const hostedBefore = hosted.hosted;
	hosted.hosted = 8;
	answers.hosted = [hostedBefore, hosted.hosted, Object.hasOwn(hosted, "hosted"), ...own(hosted)];

	const late = Object.create(obj);
	const before = late.late;
	late.late = 4;
	answers.late = [before, late.late, Object.hasOwn(late, "late"), ...own(late)];

	Object.defineProperty(obj, "fixed", { value: 1, writable: false, enumerable: true, configurable: true });
	const fixed = Object.create(obj);
	answers.fixed = [Reflect.set(fixed, "fixed", 2), Object.hasOwn(fixed, "fixed"), fixed.fixed];

	answers.direct = [obj.x, obj.gx];
	obj.sx = x + 1;
	answers.directSet = [obj.x, obj.gx, Object.create(obj).gx];
	return answers;
}
