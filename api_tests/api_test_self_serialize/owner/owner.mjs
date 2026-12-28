/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_serialize/owner/owner.mjs
 *	@Date: 2026-12-25T13:55:30-08:00 (1798235730)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:04:52-08:00 (1798236292)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const seen = { prototypeReads: 0, getterRuns: 0 };

class Inner {
	list = [{ v: "a" }];
}

export const instance = new Inner();
export const data = { a: 1 };
export const ownProxy = new Proxy(
	{ x: 1 },
	{
		getPrototypeOf() {
			seen.prototypeReads++;
			return null;
		}
	}
);
export const counter = seen;
export const frozenObj = Object.freeze({ a: 1 });
// A write module code makes through self stays in the run that made it (docs/CONTEXT-PROPAGATION.md, full
// isolation); a write the host makes through api inside a run goes to the instance instead.
export const selfWrite = (key, value) => ((self.owner[key] = value), "written");
// The framework's view of one of the namespace's members, planted in this module's own data (the caller the read
// gate's answers were checked against): the module writes it in, and unplants it again.
export const plant = () => ((self.owner.h = self.slothlet.hook), "planted");
export const unplant = () => {
	delete self.owner.h;
	return "deleted";
};
