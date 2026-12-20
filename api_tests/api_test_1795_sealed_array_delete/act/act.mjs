/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1795_sealed_array_delete/act/act.mjs
 *	@Date: 2026-12-20T09:45:34-08:00 (1797788734)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T09:48:56-08:00 (1797788936)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** The member module code held to read after its delete. */
let held;

/** Puts the named member on the array and holds it, as module code holds a member of its own. */
export const keep = () => {
	self.box.items.meta = { note: "kept" };
	held = self.box.items.meta;
};

/** Seals the array module code deletes the member from. */
export const seal = () => {
	Object.preventExtensions(self.box.items);
};

/** Deletes the member module code held. */
export const del = () => {
	delete self.box.items.meta;
};

/** Reads the member module code held, as module code reads it. */
export const read = () => held.note;

/** Puts the held member on the other node, as module code does. */
export const putOnOther = () => {
	self.box.other.held = held;
};
