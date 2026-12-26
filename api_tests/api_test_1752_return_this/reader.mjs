/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1752_return_this/reader.mjs
 *	@Date: 2026-12-22T15:00:49-08:00 (1797980449)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T15:02:23-08:00 (1797980543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module-side reader: identity checks made through `self`, outside a run and inside one.
 */
import { self } from "@cldmv/slothlet/runtime";

export function identity() {
	const alone = self.alone;
	const plain = self.plain;
	return {
		alone: alone.self() === alone,
		captured: alone.captured() === alone,
		plain: plain.self() === plain
	};
}
