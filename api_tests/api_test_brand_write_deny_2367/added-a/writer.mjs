/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/added-a/writer.mjs
 *	@Date: 2026-12-26T09:21:58-08:00 (1798305718)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:52-08:00 (1798824892)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function plainWrite(api) {
	api.data.store.n = 5;
}

export function mapSet(api) {
	api.data.store.map.set("b", 2);
}

export function dmapSet(api) {
	api.data.dmap.set("z", 9);
}

export function selfPlainWrite() {
	self.data.store.n = 5;
}

export function selfMapSet() {
	self.data.store.map.set("b", 2);
}

export function selfDmapSet() {
	self.data.dmap.set("z", 9);
}
