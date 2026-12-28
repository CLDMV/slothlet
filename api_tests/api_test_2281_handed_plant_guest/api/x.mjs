/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2281_handed_plant_guest/api/x.mjs
 *	@Date: 2026-12-26T19:31:10-08:00 (1798342270)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T17:36:02-08:00 (1798421762)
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

/** The class whose instance the module places: its method makes the module's own write, into `victim`. */
class Plant {
	hit() {
		self.victim.v.flag = "planted";
		return "WROTE";
	}
}

/** Places a class instance at the root by assignment through the api the host passed. */
export function putInstance(api) {
	api.m = new Plant();
}

/** Places a class instance at the root by definition through the api the host passed. */
export function defineInstance(api) {
	Object.defineProperty(api, "m", { value: new Plant(), writable: true, enumerable: true, configurable: true });
}

/** Places a class instance at the root by definition on `self`. */
export function defineInstanceSelf() {
	Object.defineProperty(self, "m", { value: new Plant(), writable: true, enumerable: true, configurable: true });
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

/** Assigns a function of its own on `self`, whose metadata and `leaves()` entry belong to this module. */
export function putJobSelf() {
	self.job = () => "guest";
}

/** Assigns a function of its own through the api the host passed, whose metadata belongs to this module. */
export function putJobHanded(api) {
	api.job = () => "guest";
}

/** Defines a function of its own on `self`, whose metadata belongs to this module. */
export function defineJobSelf() {
	Object.defineProperty(self, "jdef", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Assigns a plain object of its own on `self`, whose metadata belongs to this module. */
export function putObjSelf() {
	self.obj = { v: 1 };
}

/** Assigns a Proxy of its own on `self`. */
export function putProxySelf() {
	self.p = new Proxy({ v: 7 }, {});
}

/** Assigns a Proxy of its own through the api the host passed. */
export function putProxyHanded(api) {
	api.p = new Proxy({ v: 7 }, {});
}

/** Defines over the root member `m` through the api the host passed. */
export function defineHandedOver(api) {
	Object.defineProperty(api, "m", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Defines over the root member `m` on `self`. */
export function defineSelfOver() {
	Object.defineProperty(self, "m", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Assigns a plain object through a member the host holds as an accessor, through the api the host passed. */
export function putAccessorHanded(api) {
	api.acc = { v: 1 };
}

/** Assigns a plain object through a member the host holds as an accessor, on `self`. */
export function putAccessorSelf() {
	self.acc = { v: 1 };
}

/** Defines over a member the host holds as an accessor, through the api the host passed. */
export function defineAccessorHanded(api) {
	Object.defineProperty(api, "acc", { value: () => "guest", writable: true, enumerable: true, configurable: true });
}

/** Assigns a function at the root on `self` inside a full-isolation run. */
export function putSelfRun() {
	self.mset = () => "guest";
}

/** Writes a plain object over the root member `box` through the api the host passed. */
export function putBoxObject(api) {
	api.box = { first: 1 };
}

/** Writes a primitive over the root member `box` through the api the host passed. */
export function putBoxPrimitive(api) {
	api.box = 105;
}

/** Calls a callback the host passed, handing it the api the host passed to this module. */
export function callHostCallback(api, callback) {
	callback(api);
}

/** Calls a callback the host passed, with no api of its own. */
export function callHostCallbackSelf(callback) {
	callback();
}
