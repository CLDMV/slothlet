/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_method_swap/api/maker.mjs
 *	@Date: 2026-12-08T02:45:54-08:00 (1796726754)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T02:49:22-08:00 (1796726962)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Thing, original } from "../lib/thing.mjs";

export const make = () => new Thing();

export const swap = () => {
	Thing.prototype.v = function v() {
		return "new";
	};
};

export const swapDefine = () => {
	Object.defineProperty(Thing.prototype, "v", {
		value: function v() {
			return "new";
		},
		writable: true,
		configurable: true
	});
};

export const shadow = (inst) => {
	inst.v = function v() {
		return "own";
	};
};

export const restore = () => {
	Thing.prototype.v = original;
};
