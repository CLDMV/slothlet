/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/classes/base.mjs
 *	@Date: 2026-10-18T02:08:17-07:00 (1792314497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T02:26:24-07:00 (1792315584)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf exporting classes other leaves extend (#626).
 * @module api_test_raw_leaf_import.classes.base
 */

/**
 * A class to extend.
 */
export class Base {
	/**
	 * Its name.
	 * @returns {string} "base".
	 */
	kind() {
		return "base";
	}
}

/**
 * An error class to extend.
 */
export class BaseError extends Error {}

/**
 * A guarded operation.
 * @returns {string} "classes-secret".
 */
export function guardedCls() {
	return "classes-secret";
}

/**
 * An object the importer may read, holding the guarded operation.
 * @type {{secretFn: Function}}
 */
export const box = { secretFn: guardedCls };
