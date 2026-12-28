/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2489_trial/api/m.mjs
 *	@Date: 2026-12-27T15:22:50-08:00 (1798413770)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:49:38-08:00 (1798418978)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";

/**
 * What a call answered, as the code of the error it threw when it was refused.
 * @param {function(): *} call - The call.
 * @returns {*} The answer, or the code thrown.
 */
const ok = (call) => {
	try {
		return call();
	} catch (error) {
		return error?.code ?? `${error?.name}: ${error?.message?.split("\n")[0] ?? String(error)}`;
	}
};

// A: the reg node's own members, outside and in a run.
export const isMap = () => ok(() => String(util.types.isMap(self.reg)));
export const boxPw = () => ok(() => self.reg.box?.pw ?? "MISSING");
export const callHi = () => ok(() => String(self.reg.hi()));
export const descBox = () =>
	ok(() => {
		const described = Object.getOwnPropertyDescriptor(self.reg, "box");
		return described === undefined ? "none" : (described.value?.pw ?? "desc");
	});
export const writeBox = () =>
	ok(() => {
		self.reg.box.pw = "W";
		return self.reg.box.pw;
	});
export const nestedBoxPw = () => ok(() => self.data.reg.box?.pw ?? "MISSING");
export const nestedCallHi = () => ok(() => String(self.data.reg.hi()));
export const nestedDescBox = () =>
	ok(() => {
		const described = Object.getOwnPropertyDescriptor(self.data.reg, "box");
		return described === undefined ? "none" : (described.value?.pw ?? "desc");
	});
export const nestedWriteBox = () =>
	ok(() => {
		self.data.reg.box.pw = "W";
		return self.data.reg.box.pw;
	});

// B: the run's own writes to the object's members, and the engine's methods, with one member denied.
export const countSet = () =>
	ok(() => {
		self.reg.count = 5;
		return String(self.reg.count);
	});
export const incTwice = () =>
	ok(() => {
		self.reg.inc();
		self.reg.inc();
		return String(self.reg.count);
	});
export const addFresh = () =>
	ok(() => {
		self.reg.fresh = 1;
		return String(self.reg.fresh);
	});
export const dropBox = () =>
	ok(() => {
		delete self.reg.box;
		return String("box" in self.reg);
	});
export const mapSetGet = () =>
	ok(() => {
		self.reg.set("k", 9);
		return String(self.reg.get("k"));
	});
export const newMapSize = () => ok(() => String(new Map(self.reg).size));
export const forEachSum = () =>
	ok(() => {
		let seen = "";
		self.reg.forEach((value, key) => {
			seen += key + (value?.n ?? value);
		});
		return seen;
	});
export const iterKeys = () =>
	ok(() => {
		let seen = "";
		for (const [key] of self.reg) seen += key;
		return seen;
	});
export const putOp = () => ok(() => String(self.reg.put()));
export const privateRead = () => ok(() => String(self.reg.readPrivate()));
export const structuredSize = () => ok(() => String(structuredClone(self.reg).size));
export const dateSetGet = () =>
	ok(() => {
		self.date.setTime(1000);
		return String(self.date.getTime());
	});
export const expExec2 = () =>
	ok(() => {
		const first = self.exp.exec("abx");
		const second = self.exp.exec("abx");
		return `${first?.[0] ?? "null"},${second === null || second === undefined ? "null" : (second?.[0] ?? "null")}`;
	});
export const bytesSub = () => ok(() => String(self.bytes.subarray(0, 4).length));
export const bytesIndexWrite = () =>
	ok(() => {
		self.bytes[0] = 8;
		return String(self.bytes[0]);
	});
export const viewSetGet = () =>
	ok(() => {
		self.view.setUint8(0, 7);
		return String(self.view.getUint8(0));
	});

// D: the listing and JSON routes, with box denied.
export const regJson = () => ok(() => JSON.stringify(self.reg));
export const regSpread = () => ok(() => JSON.stringify({ ...self.reg }));
export const regKeys = () => ok(() => Object.keys(self.reg).join(","));
export const regForIn = () =>
	ok(() => {
		let seen = "";
		for (const key in self.reg) seen += `${key},`;
		return seen;
	});
export const regDescs = () => ok(() => Object.keys(Object.getOwnPropertyDescriptors(self.reg)).join(","));
export const dateJson = () => ok(() => JSON.stringify(self.date));
export const expLastIndexSet = () =>
	ok(() => {
		self.exp.lastIndex = 0;
		return String(self.exp.lastIndex);
	});

// Guard: the instance's state read from outside after a run.
export const instanceState = () =>
	ok(() =>
		JSON.stringify({
			count: self.reg.count,
			box: "box" in self.reg,
			fresh: self.reg.fresh === undefined ? "none" : self.reg.fresh,
			size: self.reg.size
		})
	);

/**
 * The first read of the big typed array's length, as module m: the reader a deny on big reaches.
 * @returns {number} The length.
 */
export function bigLen() {
	return self.big.length;
}
