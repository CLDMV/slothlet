/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1472_object_replace/api/data/prox.mjs
 *	@Date: 2026-12-18T01:07:57-08:00 (1797584877)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:22:13-08:00 (1797585733)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A transparent proxy over a plain object a file's default export holds, answering an accessor
 * (`answered`) from its own traps and enumerating it: nothing on the target holds it, and what the walk sees of the
 * member without the proxy's traps is nothing at all.
 * @module api_test_1472_object_replace.api.data.prox
 */

const target = {
	pt: 1
};

export default new Proxy(target, {
	get(t, key, receiver) {
		if (key === "answered") return 1;
		return Reflect.get(t, key, receiver);
	},
	getOwnPropertyDescriptor(t, key) {
		if (key === "answered") return { get: () => 1, set: () => {}, enumerable: true, configurable: true };
		return Reflect.getOwnPropertyDescriptor(t, key);
	},
	ownKeys(t) {
		return [...Reflect.ownKeys(t), "answered"];
	}
});
