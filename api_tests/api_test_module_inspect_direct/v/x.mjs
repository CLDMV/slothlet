/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_direct/v/x.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Values whose own inspect hook answers the value it ran on, for a module that calls the hook by hand.
 * @module api_test_module_inspect_direct.v.x
 */

import util from "node:util";

const C = util.inspect.custom;

class Guard {
	a = 1;
	[C]() {
		return this;
	}
}

class SubUrl extends URL {
	[C]() {
		return this;
	}
}

class EmptyUrl extends URL {}

export const guard = new Guard();
export const subUrl = new SubUrl("https://example.com/sub");
export const emptyUrl = new EmptyUrl("https://example.com/empty");
export const url = new URL("https://example.com/x");
export const headers = new Headers({ a: "b" });
export const protoUrl = Object.create(URL.prototype);
export const plain = {
	a: 1,
	[C]() {
		globalThis.__inspectDirect.runs = (globalThis.__inspectDirect.runs ?? 0) + 1;
		globalThis.__inspectDirect.thisIsProxy = util.types.isProxy(this);
		return this;
	}
};

// What a hook handed back is compared against, to tell the value itself from the node that fronts it.
globalThis.__inspectDirect = { raw: { guard, subUrl, emptyUrl, url, headers, protoUrl, plain } };
