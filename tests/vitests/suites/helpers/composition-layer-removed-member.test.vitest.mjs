/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/composition-layer-removed-member.test.vitest.mjs
 *	@Date: 2026-11-29T23:11:49-08:00 (1796022709)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:43-08:00 (1796023183)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A composition layer member deleted through the layer, then described and defined again.
 *
 * @description
 * Deleting a member of the value through its layer hides it from the layer (the value keeps it). Described after that,
 * it is missing; defined again, it starts from nothing, as a new member of an object does, so an attribute the
 * definition leaves out is false. Each call runs on the layer and on a plain function twin.
 * @module tests/vitests/suites/helpers/composition-layer-removed-member
 */

import { describe, it, expect } from "vitest";
import { copyForComposition } from "#helpers/composition";

/**
 * A function with one member, its layer, and a plain twin of it.
 * @returns {{value: Function, layer: Function, twin: Function}} The three.
 */
function setup() {
	const value = function source() {};
	value.member = 1;
	const twin = function twinSource() {};
	twin.member = 1;
	return { value, layer: copyForComposition(value, { addsMembers: true }), twin };
}

describe("composition > a member deleted through the layer", () => {
	it("is no longer described, while the value keeps it", () => {
		const { value, layer, twin } = setup();
		expect(delete layer.member).toBe(delete twin.member);
		expect(Object.getOwnPropertyDescriptor(layer, "member")).toBe(Object.getOwnPropertyDescriptor(twin, "member"));
		expect(value.member).toBe(1);
	});

	it("starts from nothing when defined again", () => {
		const { value, layer, twin } = setup();
		delete layer.member;
		delete twin.member;
		expect(Reflect.defineProperty(layer, "member", { value: 2 })).toBe(Reflect.defineProperty(twin, "member", { value: 2 }));
		expect(Object.getOwnPropertyDescriptor(layer, "member")).toEqual(Object.getOwnPropertyDescriptor(twin, "member"));
		expect(value.member).toBe(1);
	});
});
