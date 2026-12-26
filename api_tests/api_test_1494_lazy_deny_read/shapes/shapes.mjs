/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/shapes/shapes.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T02:26:05-08:00 (1797589565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The descriptor shapes: a plain object, a class instance, an instance inside a Map, and an object
 * with its own prototype, each a member of the folder's namespace.
 * @module api_tests/api_test_1494_lazy_deny_read/shapes/shapes
 */

/** A class whose instances hold the secret on a member of their own. */
class Box {
	constructor() {
		this.other = { s: "CLS-SECRET" };
	}
}

/** The plain object member the base descriptor row denies. */
export const box = { s: "SECRET" };

/** A class instance member. */
export const alone = new Box();

/** A Map holding an instance of its own. */
export const mapped = new Map([["inst", new Box()]]);

/** An object with a prototype that is not Object.prototype. */
export const owned = Object.create(
	{ from: "prototype" },
	{
		s: { value: "PROTO-SECRET", enumerable: true, writable: true, configurable: true }
	}
);
