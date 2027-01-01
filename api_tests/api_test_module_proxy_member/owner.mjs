/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_member/owner.mjs
 *	@Date: 2026-12-27T12:30:00-08:00 (1798403400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:14-08:00 (1798825094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const v = "V";
export const list = ["L0", "L1"];
export const own = () => self.owner.v;
export const ownElement = () => self.owner.list[0];

const log = [];
/** The keys the Proxy's `get` trap was asked for since the last call. */
export const trapLog = () => log.splice(0);

const make = () => ({ secret: "PS", open: "PO", fn: () => "F", nested: { open: "NO", hid: "NH" } });
export const plain = make();
export const px = new Proxy(make(), {
	get(target, key, receiver) {
		if (typeof key === "string") log.push(key);
		if (key === "boom") throw new Error(`boom:${target.secret}`);
		return Reflect.get(target, key, receiver);
	}
});

/** A Proxy over a function that holds a member. */
export const callable = new Proxy(
	Object.assign(() => "CF", { member: "CM" }),
	{ get: (target, key, receiver) => Reflect.get(target, key, receiver) }
);
export const ownProxy = () => self.owner.px.open;

/** The same members on a function. */
export function fnm() {
	return 1;
}
Object.assign(fnm, make());

/** A plain object holding a Proxy. */
export const holder = { a: 1, in: new Proxy({ secret: "HS", open: "HO" }, {}) };

/** A class instance: its keys are in the order the constructor sets them. */
export const instance = new (class {
	constructor() {
		this.secret = "PS";
		this.open = "PO";
		this.nested = { open: "NO" };
	}
})();

/** A data member ahead of a getter. */
export const got = {
	pub: 1,
	get secret() {
		return 2;
	}
};

/** A Proxy over an array. */
export const listProxy = new Proxy(["A", "B"], {});
