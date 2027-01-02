/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2735_removal_asks_the_stack/a/store.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:00:00-08:00 (1798876800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module added at runtime whose `take()` deletes its own member through `self`, so a delete made by a
 * module (not by the host) can be asked of the ownership stack like any other (#2735).
 * @module api_test_2735_removal_asks_the_stack/a/store
 */
import { self } from "@cldmv/slothlet/runtime";

export const old = () => "file";
export const one = () => 1;
export const take = () => {
	delete self.p.store.old;
	return "done";
};
