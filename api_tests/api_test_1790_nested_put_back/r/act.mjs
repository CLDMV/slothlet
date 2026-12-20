/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1790_nested_put_back/r/act.mjs
 *	@Date: 2026-12-20T03:01:57-08:00 (1797764517)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:33:43-08:00 (1797766423)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What module code held to put back. */
let kept;
let keptDeep;

/** Holds the nested members module code puts back. */
export const keep = () => {
	kept = self.r.box.h;
	keptDeep = self.r.box.mid.leaf;
};

/** Deletes the nested members module code holds. */
export const del = () => {
	delete self.r.box.h;
	delete self.r.box.mid.leaf;
};

/** Puts the held members back. */
export const restore = () => {
	self.r.box.h = kept;
	self.r.box.mid.leaf = keptDeep;
};

/** Puts a different object where the deleted member was. */
export const restoreDifferent = () => {
	self.r.box.h = { t: 9 };
	self.r.box.mid.leaf = { t: 9 };
};
