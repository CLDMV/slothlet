/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_members/shadowdir/toString.mjs
 *	@Date: 2026-11-04T21:15:39-08:00 (1793855739)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:28-08:00 (1798824988)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file named like an `Object.prototype` member (#630), composed as `api.shadowdir.toString`.
 * @module api_test_inherited_members/shadowdir/toString
 */

/** @returns {string} Marker. */
export default function toString() {
	return "file toString";
}
