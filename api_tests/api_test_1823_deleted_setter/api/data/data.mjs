/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/api/data/data.mjs
 *	@Date: 2026-12-22T19:31:52-08:00 (1797996712)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:34:15-08:00 (1798011255)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting objects whose accessors its file deletes or replaces, one pair while it loads and
 * one pair on a call, the get-and-set pairs and the copied accessor the runtime-define rows write, and the functions a
 * run calls into the file with.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeValues, stateOf, takeDown, SYM_KEY } from "../../lib/values.mjs";

const values = makeValues();

/** The accessor its file deleted while it loaded. */
export const del = values.del;
/** The accessor its file replaced while it loaded: the second setter answers a write. */
export const replaced = values.replaced;
/** The accessor still there when the api is built, deleted on a call into the file. */
export const late = values.late;
/** The accessor still there when the api is built, replaced on a call into the file. */
export const lateReplaced = values.lateReplaced;
/** The get-and-set accessor its file deleted while it loaded. */
export const ga = values.ga;
/** The get-and-set accessor still there when the api is built, deleted on a call into the file. */
export const lateGa = values.lateGa;
/** The getter-only accessor still there when the api is built, deleted on a call into the file. */
export const lateGo = values.lateGo;
/** The get-and-set accessor whose setter throws, deleted on a call into the file. */
export const trap = values.trap;
/** The accessor whose setter throws, replaced on a call into the file by one that does not. */
export const trapReplaced = values.trapReplaced;
/** The symbol-keyed accessor whose setter throws, deleted on a call into the file. */
export const symTrap = values.symTrap;
/** The accessor a runtime define copies onto another node; its setter stores on this object. */
export const keep = values.keep;

/**
 * A read into the file, which changes nothing.
 * @returns {number} What `del`'s store holds.
 */
export function peek() {
	return values.del.store;
}

/**
 * The call into the file that deletes and replaces the late accessors.
 * @returns {void}
 */
export function setup() {
	takeDown(values);
}

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return stateOf(values);
}

/**
 * The copy a module makes through its own `self`: `keep`'s accessor is defined onto the data node under another name,
 * the ordinary mixin a runtime define is, and a write through the new name runs the setter (#1823).
 * @returns {void}
 */
export function mixinByModule() {
	const descriptor = Object.getOwnPropertyDescriptor(self.data.keep, "acc");
	Object.defineProperty(self.data, "zz", descriptor);
	self.data.zz = 3;
}

/**
 * The same copy, made through `self` onto a plain folder node rather than a module namespace node (#1823).
 * @returns {void}
 */
export function mixinFolderByModule() {
	const descriptor = Object.getOwnPropertyDescriptor(self.data.keep, "acc");
	Object.defineProperty(self.folder, "zz", descriptor);
	self.folder.zz = 3;
}

/**
 * A module write through its own `self` to the accessor its file deleted while it loaded: the module's object holds
 * nothing there, so the write is a plain data one on the object (#1823).
 * @returns {number[]} What the read after the write answers, and what the store holds.
 */
export function writeGaByModule() {
	self.data.ga.acc = 5;
	return [self.data.ga.acc, self.data.ga.store];
}

/**
 * A module write through its own `self` to the accessor its teardown deleted: the module's object holds nothing there,
 * so the write is a plain data one on the object (#1823).
 * @returns {number[]} What the read after the write answers, and what the store holds.
 */
export function writeLateByModule() {
	self.data.late.gone = 5;
	return [self.data.late.gone, self.data.late.store];
}

/**
 * A module write through its own `self` to the accessor its file replaced while it loaded: the setter its object holds
 * now decides the write (#1823).
 * @returns {number} What the store holds after the write.
 */
export function writeReplacedByModule() {
	self.data.replaced.moved = 5;
	return self.data.replaced.store;
}

/**
 * A module write through its own `self` to the accessor its teardown replaced: the setter its object holds now decides
 * the write (#1823).
 * @returns {number} What the store holds after the write.
 */
export function writeLateReplacedByModule() {
	self.data.lateReplaced.moved = 5;
	return self.data.lateReplaced.store;
}

/**
 * A module write through its own `self` to the get-and-set accessor its teardown deleted (#1823).
 * @returns {number} What the store holds after the write.
 */
export function writeLateGaByModule() {
	self.data.lateGa.acc = 5;
	return self.data.lateGa.store;
}

/**
 * A module write through its own `self` to the getter-only accessor its teardown deleted (#1823).
 * @returns {number} What the store holds after the write.
 */
export function writeLateGoByModule() {
	self.data.lateGo.acc = 5;
	return self.data.lateGo.store;
}

/**
 * A module write through its own `self` to the throwing get-and-set accessor its teardown deleted (#1823).
 * @returns {void}
 */
export function writeTrapByModule() {
	self.data.trap.acc = 5;
}

/**
 * A module write through its own `self` to the throwing accessor its teardown replaced (#1823).
 * @returns {void}
 */
export function writeTrapReplacedByModule() {
	self.data.trapReplaced.moved = 5;
}

/**
 * A module write through its own `self` to the throwing accessor held under a symbol key, which its teardown deleted
 * (#1823).
 * @returns {void}
 */
export function writeSymTrapByModule() {
	self.data.symTrap[SYM_KEY] = 5;
}
