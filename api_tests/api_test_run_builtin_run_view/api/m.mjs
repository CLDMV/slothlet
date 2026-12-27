/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_run_view/api/m.mjs
 *	@Date: 2026-12-27T13:42:26-08:00 (1798407746)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T14:23:45-08:00 (1798410225)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows call: every op does one thing to a built-in the tree holds and answers what it
 * gave, so a row holds the answers the run's own copy of each built-in must give in the run, and the instance's state
 * after it says what stayed in the run.
 * @module api_tests/api_test_run_builtin_run_view/api/m
 */
import { self } from "@cldmv/slothlet/runtime";

/** Reads a `Map` subclass's own data member. */
export const readCount = () => self.reg.count;

/** Writes a `Map` subclass's own data member, then reads it back. */
export const writeCount = () => {
	self.reg.count = 5;
	return self.reg.count;
};

/** Calls a `Map` subclass's method that changes its own data member. */
export const incCount = () => self.reg.inc();

/** Defines a `Map` subclass's own member that held none. */
export const addFresh = () => {
	self.reg.fresh = 1;
	return self.reg.fresh;
};

/** Deletes a `Map` subclass's own member, then asks `in` for it. */
export const dropBox = () => {
	delete self.reg.box;
	return "box" in self.reg;
};

/** Copies a `Map` subclass with `structuredClone`, as native code takes it. */
export const clone = () => {
	const copy = structuredClone(self.reg);
	return copy instanceof Map ? "map" : "other";
};

/** Runs `Buffer.from` over an `ArrayBuffer` subclass the tree holds. */
export const bufFrom = () => Buffer.from(self.abs).length;

/** Builds a `Blob` over an `ArrayBuffer` subclass the tree holds. */
export const blobSize = () => new Blob([self.abs]).size;

/** Runs `exec` on a plain regular expression the tree holds, then reads its `lastIndex`. */
export const reExec = () => {
	self.exp.exec("abcb");
	return self.exp.lastIndex;
};

/** Calls an `ArrayBuffer` subclass's method that reads its private field. */
export const privateRead = () => self.abs.sec();

/** Asks whether a `Map` subclass's method answering `this` answers the value `self` hands out. */
export const meSame = () => self.reg.me() === self.reg;

/** Reads an entry a `Map` subclass holds, as a control the run's copy answers. */
export const getEntry = () => self.reg.get("a");

/** Reads a denied member of a `Map` subclass. */
export const boxPw = () => self.reg.box.pw;

/** Calls a denied method of a `Map` subclass. */
export const callHi = () => self.reg.hi();

/** Reads a denied member of a `Map` subclass through `getOwnPropertyDescriptor`. */
export const descBox = () => Object.getOwnPropertyDescriptor(self.reg, "box").value.pw;

/** Reads a denied member of a `Uint8Array` subclass. */
export const bytesBoxPw = () => self.bytes.box.pw;

/** Calls a denied method of a `Uint8Array` subclass. */
export const bytesHi = () => self.bytes.hi();

/** Writes a denied member of a `Uint8Array` subclass, then reads it back. */
export const bytesWrite = () => {
	self.bytes.box.pw = "W";
	return self.bytes.box.pw;
};

/** Reads a denied member of a `DataView` subclass. */
export const viewBoxPw = () => self.view.box.pw;

/** Writes a denied member of a `DataView` subclass, then reads it back. */
export const viewBoxWrite = () => {
	self.view.box.pw = "W";
	return self.view.box.pw;
};

/** Calls a `Map` subclass's method that writes an entry, as a module added at runtime does. */
export const put = () => self.reg.put();
