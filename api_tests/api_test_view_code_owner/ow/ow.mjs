/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_view_code_owner/ow/ow.mjs
 *	@Date: 2026-12-28T03:19:03-08:00 (1798456743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:27-08:00 (1798825287)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner: data whose code (methods, getters, Proxy traps) reads the vault.
 */

import { self } from "@cldmv/slothlet/runtime";
const read = () => self.vault.forOwner;
const code = () => ({ toJSON: () => self.vault.forOwner });
const getter = () => ({
	get s() {
		return self.vault.forOwner;
	}
});
const proxy = () => new Proxy({ s: 0 }, { get: (t, k) => (k === "s" ? self.vault.forOwner : t[k]) });
class Own {
	toJSON() {
		return self.vault.forOwner;
	}
}
class Maps extends Map {
	get() {
		return self.vault.forOwner;
	}
}
class Sets extends Set {
	has() {
		return self.vault.forOwner;
	}
}
const own = () => Object.assign(new Map(), code());

export const elt = [code()];
export const eltIn = { arr: [code()] };
export const mem = { m: code() };
export const o = mem;
export const refusedBeside = [code(), "X"];
export const got = { arr: [getter()] };
export const gm = { m: getter() };
export const prox = { arr: [proxy()] };
export const proxM = { m: proxy() };
export const map = { arr: [own()] };
export const mapM = { m: own() };
export const cls = { arr: [new Own()] };
export const clsM = { m: new Own() };
export const meth = { arr: [{ read }] };
export const methM = { m: { read } };
export const mapSub = { m: new Maps([["a", 1]]), arr: [new Maps([["a", 1]])] };
export const setSub = { m: new Sets([1]), arr: [new Sets([1])] };
export const trapKeys = {
	arr: [
		new Proxy(
			{ s: 0 },
			{
				ownKeys: (t) => (self.vault.forOwner, Reflect.ownKeys(t))
			}
		)
	]
};
export const trapHas = { arr: [new Proxy({ s: 0 }, { has: (t, k) => (self.vault.forOwner, Reflect.has(t, k)) })] };
export const trapDesc = {
	arr: [
		new Proxy(
			{ s: 0 },
			{
				getOwnPropertyDescriptor: (t, k) => (self.vault.forOwner, Reflect.getOwnPropertyDescriptor(t, k))
			}
		)
	]
};
export const listed = ["L0", "L1"];
export const held = {
	toJSON: () => ({
		map: new Maps([["a", 1]]),
		set: new Sets([1]),
		keys: trapKeys.arr[0],
		has: trapHas.arr[0],
		desc: trapDesc.arr[0]
	})
};
export const kept = { arr: [] };
export const keep = (value) => void (kept.arr[0] = value);
export const write = () => void (self.ow.kept.arr[0] = { toJSON: () => self.vault.forOwner });
export const writeRaw = () => void (kept.arr[0] = { toJSON: () => self.vault.forOwner });
export const handOwn = () => void self.ow.keep({ toJSON: () => self.vault.forOwner });
export const syn = new Proxy(
	{ x: "RAWX", y: { k: "RAWY" }, z: "Z" },
	{ get: (t, k) => (k === "x" ? { k: "GOTX" } : k === "y" ? "GOTY" : t[k]) }
);
export const syn2 = new Proxy({ x: "RAWX", z: "Z" }, { get: (t, k) => (k === "x" ? { k: self.vault.forReader } : t[k]) });
