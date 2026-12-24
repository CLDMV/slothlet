/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_guards/masks/masks.mjs
 *	@Date: 2026-12-24T11:44:08-08:00 (1798141448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T11:55:48-08:00 (1798142148)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Arrays held through the module's own `Proxy` for the serialization guards: a masking one that answers
 * a fixed string for its first element from its `get` trap, a two-element one of the same kind, the mask held inside a
 * plain object, a pass-through one over a long array, and a pass-through one over an empty array. Nothing here has a
 * `toJSON` of its own, so serializing any of them asks the array's node for its elements through the array itself, and
 * the `get` trap is what answers an element.
 * @module api_test_serialize_guards/masks
 */

/** A `Proxy` over an array whose first element's read is answered with a fixed string, the rest as the array holds them. */
export const mask = new Proxy(["RAW"], {
	get: (target, key, receiver) => (key === "0" ? "***" : Reflect.get(target, key, receiver))
});

/** The same masking `Proxy` over two elements, so a rule can deny the second while the first is answered. */
export const maskTwo = new Proxy(["RAW", "TWO"], {
	get: (target, key, receiver) => (key === "0" ? "***" : Reflect.get(target, key, receiver))
});

/** The mask held inside a plain object, so serializing the object reads the array under it. */
export const ns = { arr: mask };

/** A pass-through `Proxy` over a long array: every element read answers as the array holds it. */
export const big = new Proxy(
	Array.from({ length: 70000 }, (_, index) => index),
	{ get: (target, key, receiver) => Reflect.get(target, key, receiver) }
);

/** A pass-through `Proxy` over an empty array. */
export const hollow = new Proxy([], { get: (target, key, receiver) => Reflect.get(target, key, receiver) });
