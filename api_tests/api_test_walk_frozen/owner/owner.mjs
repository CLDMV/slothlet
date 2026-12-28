/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_walk_frozen/owner/owner.mjs
 *	@Date: 2026-12-27T17:28:32-08:00 (1798421312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T17:28:32-08:00 (1798421312)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

class Holder {
	secret = "S-instance";
}
class Mixed {
	ok = "OK-instance";
	secret = "S-mixed-instance";
}

// Everything under `vault` is denied to the reader.
export const vault = {
	object: Object.freeze({ secret: "S-object" }),
	array: Object.freeze(["S-array"]),
	instance: Object.freeze(new Holder())
};
// An allowed object holding a frozen object the reader is denied.
export const box = { ok: "OK-box", sealed: Object.freeze({ secret: "S-nested" }) };
// Frozen values the reader may read, each with one member it may not.
export const mixed = Object.freeze({ ok: "OK-mixed", secret: "S-member" });
export const list = Object.freeze(["S-element", "OK-element"]);
export const holder = Object.freeze(new Mixed());
export const deep = Object.freeze({ inner: Object.freeze({ ok: "OK-deep", secret: "S-deep" }) });
export const loose = { ok: "OK-loose", secret: "S-loose" };

export const touch = (key) => ((self.owner[key] = "t"), "written");
export const writeFrozen = () => ((self.owner.written = Object.freeze({ ok: "OK-written", secret: "S-written" })), "written");
export const plant = () => ((self.owner.planted = { frozen: self.owner.mixed, loose: self.owner.loose }), "written");
