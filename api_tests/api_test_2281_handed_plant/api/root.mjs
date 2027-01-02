/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2281_handed_plant/api/root.mjs
 *	@Date: 2026-12-26T19:31:13-08:00 (1798342273)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T12:48:51-08:00 (1798404531)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** The instance's base module: nothing of its own, the added modules are the test's subjects. */
export const marker = "base";

/** Defines an object of its own on `self`: the member and what it holds are the root module's (#1483). */
export function defineM() {
	Object.defineProperty(self, "m", { value: { v: 1, in: { w: 2 } }, writable: true, enumerable: true, configurable: true });
}

/** Defines a function of its own on `self`. */
export function defineFn() {
	Object.defineProperty(self, "fn", { value: () => "root", writable: true, enumerable: true, configurable: true });
}

/** Assigns the object through the api the host handed the module. */
export function assignM(api) {
	api.m = { v: 1, in: { w: 2 } };
}

/** Reads the member the definition placed, through `self`, reporting a refusal by its code. */
export function readM() {
	try {
		return self.m.v;
	} catch (e) {
		return e?.code ?? String(e);
	}
}
