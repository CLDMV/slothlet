/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_r5/api/mod.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose functions store `data.box` under the run's own key and write through it, so a row can
 * drive the module-side path of a write a full run makes through a stored node (#1394 round 5).
 * @module api_test_run_view_r5/api/mod
 */

import { self } from "@cldmv/slothlet/runtime";

export const store = () => {
	self.x = self.data.box;
};

export const write = () => {
	self.x.n = 5;
};

export const writeInner = () => {
	self.x.inner.n = 5;
};

export const define = () => {
	Object.defineProperty(self.x, "dn", { value: 5, writable: true, enumerable: true, configurable: true });
};

export const del = () => {
	delete self.x.n;
};

export const all = () => {
	self.x = self.data.box;
	self.x.n = 5;
};

export const read = () => self.x.n;

export const readBox = () => self.data.box.n;

export const hasN = () => "n" in self.x;
