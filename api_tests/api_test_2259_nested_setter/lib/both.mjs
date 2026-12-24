/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/lib/both.mjs
 *	@Date: 2026-12-23T21:15:07-08:00 (1798089307)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T21:33:10-08:00 (1798090390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The one object two files export. `me` stores three times what it is given on this object, and the other
 * members change `me` on the object itself. `restore` puts it back as it was made (the object lives
 * as long as the process), and `raw` answers what it stores.
 */
export const both = { held: 1 };

/**
 * Put `me` and what it stores back as they were made.
 * @returns {void}
 */
export function restore() {
	both.held = 1;
	Object.defineProperty(both, "me", {
		get: () => both.held,
		set: (value) => {
			both.held = value * 3;
		},
		enumerable: true,
		configurable: true
	});
}
restore();
both.restore = restore;
both.raw = () => both.held;

both.remove = () => {
	delete both.me;
};
both.store = () => {
	Object.defineProperty(both, "me", { value: 2, writable: true, enumerable: true, configurable: true });
};
both.lock = () => {
	Object.defineProperty(both, "me", { value: 2, writable: false, enumerable: true, configurable: true });
};
both.swap = () => {
	Object.defineProperty(both, "me", {
		get: () => both.held,
		set: (value) => {
			both.held = value * 4;
		},
		enumerable: true,
		configurable: true
	});
};
