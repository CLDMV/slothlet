/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/wrapper-base-chain.test.vitest.mjs
 *	@Date: 2026-11-29T23:26:26-08:00 (1796023586)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:36:35-08:00 (1796024195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview WrapperBase's chain registration in a copy of its own: what it refuses before the chain is registered,
 * a chain whose layers ask for no table, and the clock of an instance that has none.
 *
 * @description
 * slothlet's own layer files build the wrapper class chain once, as they load. Each case here loads a fresh copy of the
 * file, so its table and chain start empty, and drives the rules that build depends on.
 * @module tests/vitests/suites/unified-wrapper/wrapper-base-chain
 */

import { pathToFileURL } from "node:url";
import { describe, it, expect } from "vitest";
import { internalLibPath } from "../../setup/internal-resolve.mjs";
import { DEFAULT_CLOCK } from "#helpers/clock";

let copies = 0;

/**
 * A fresh copy of the WrapperBase file.
 * @returns {Promise<Function>} Its WrapperBase.
 */
async function freshBase() {
	const url = `${pathToFileURL(internalLibPath("handlers/unified-wrapper/base.mjs")).href}?copy=wrapper-base-chain-${++copies}`;
	return (await import(url)).WrapperBase;
}

describe("WrapperBase > building the chain", () => {
	it("refuses a second entry under the same group and name", async () => {
		const WrapperBase = await freshBase();
		WrapperBase.define("group", { a: () => "a" });
		expect(() => WrapperBase.define("group", { a: () => "again" })).toThrow();
		expect(() => WrapperBase.define("group", { b: () => "b" })).not.toThrow();
	});

	it("refuses a chain with a class between it and WrapperBase that was not recorded as a layer", async () => {
		const WrapperBase = await freshBase();
		class Unrecorded extends WrapperBase {}
		class Top extends Unrecorded {}
		expect(() => WrapperBase.register(Top, Symbol("token"))).toThrow();
	});

	it("registers a chain whose layers ask for no table, and refuses a second registration", async () => {
		const WrapperBase = await freshBase();
		const Layer = WrapperBase.layer(class extends WrapperBase {});
		const taken = [];
		const Linked = WrapperBase.layer(class extends Layer {});
		WrapperBase.linkLayer(Linked, (table, cls) => taken.push(cls));
		class Top extends Linked {}
		WrapperBase.register(Top, Symbol("token"));
		expect(taken).toEqual([Top]);
		expect(() => WrapperBase.register(Top, Symbol("token"))).toThrow();
	});
});

describe("WrapperBase > the clock", () => {
	it("is the instance's clock, or the default for an instance that has none", async () => {
		const WrapperBase = await freshBase();
		const clock = { now: () => 1 };
		expect(new WrapperBase({ clock }).____clock).toBe(clock);
		expect(new WrapperBase({}).____clock).toBe(DEFAULT_CLOCK);
	});
});
