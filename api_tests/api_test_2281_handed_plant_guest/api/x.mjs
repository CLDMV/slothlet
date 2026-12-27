/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2281_handed_plant_guest/api/x.mjs
 *	@Date: 2026-12-26T19:31:10-08:00 (1798342270)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T12:48:52-08:00 (1798404532)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** The write the module makes: into a value of `victim`, which this module does not own. */
const write = () => {
	self.victim.v.flag = "planted";
};

/** Stores the same function on the api root both ways: through the api the host passed, and through `self`. */
export function plant(api) {
	api.viaHanded = write;
	self.viaSelf = write;
}

/** Assigns the write to a root member the host made read-only, through the api the host passed. */
export function putRefused(api) {
	api.ro = write;
}

/** Assigns the write to a root member the host made read-only, through `self`. */
export function putSelfRefused() {
	self.ro = write;
}

/** Places a function at the root by assignment through the api the host passed. */
export function putHanded(api) {
	api.m = () => "guest";
}

/** Places a function at the root by assignment through `self`. */
export function putSelf() {
	self.m = () => "guest";
}

/** Places a function at the root by definition through the api the host passed. */
export function defineHanded(api) {
	Object.defineProperty(api, "mdef", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Places a function at the root by definition on `self`. */
export function defineSelf() {
	Object.defineProperty(self, "mself", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Places a function at the root by definition on `self` inside a full-isolation run. */
export function defineSelfRun() {
	Object.defineProperty(self, "mrun", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}
