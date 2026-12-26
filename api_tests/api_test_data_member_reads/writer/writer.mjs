/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/writer/writer.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:51-08:00 (1797751431)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module a write rule grants the owner's subtree, changing the owner's frozen data object and
 * global regular expression through `self`. Each attempt is its own call.
 * @module api_tests/api_test_data_member_reads/writer/writer
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a change, reporting what it gave or the code it was refused with.
 * @param {Function} change - The change.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
/**
 * Hand the frozen member's holder to whoever calls, as the writer holds it.
 * @returns {object} The frozen holder.
 */
export const handFrozen = () => self.owner.cfg;

/**
 * Hand the unfrozen member's holder to whoever calls, as the writer holds it.
 * @returns {object} The unfrozen holder.
 */
export const handOpen = () => self.owner.open;

/**
 * Call a method the writer puts on `Map.prototype` through the frozen member's map, and take it off again: what the
 * writer's own use of the view changes, it changes.
 * @returns {{value?: unknown, error?: string}} What the method gave, or the code a change it made was refused with.
 */
export const frozenMapProtoMethod = () =>
	attempt(() => {
		Map.prototype.__probeMethod = function () {
			this.set("writer", 1);
			return "ran";
		};
		try {
			return self.owner.cfg.map.__probeMethod();
		} finally {
			delete Map.prototype.__probeMethod;
		}
	});

/** @returns {{value?: unknown, error?: string}} Adding an entry to the frozen member's map through the writer's own hand-off. */
export const handFrozenSet = () => attempt(() => self.writer.handFrozen().map.set("writer", 1));

/** @returns {{value?: unknown, error?: string}} Adding an entry to the unfrozen member's map. */
export const openMapSet = () => attempt(() => self.owner.open.map.set("writer", 1));

const attempt = (change) => {
	try {
		return { value: change() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/** @returns {{value?: unknown, error?: string}} Adding an entry to the frozen member's map. */
export const frozenMapSet = () => attempt(() => self.owner.cfg.map.set("writer", 1));

/** @returns {{value?: unknown, error?: string}} Deleting an entry from the frozen member's map. */
export const frozenMapDelete = () => attempt(() => self.owner.cfg.map.delete("a"));

/** @returns {{value?: unknown, error?: string}} Changing the frozen member's date. */
export const frozenDateSet = () => attempt(() => self.owner.cfg.when.setTime(7));

/** @returns {{value?: unknown, error?: string}} Writing an element of the frozen member's typed array. */
export const frozenBytesIndex = () =>
	attempt(() => {
		self.owner.cfg.bytes[0] = 9;
	});

/** @returns {{value?: unknown, error?: string}} Writing `lastIndex` on the global regular expression. */
export const gLastIndexWrite = () =>
	attempt(() => {
		self.owner.re.lastIndex = 2;
	});

/** @returns {{value?: unknown, error?: string}} Running `exec` on the global regular expression. */
export const gExec = () => attempt(() => self.owner.re.exec("axb"));

/** @returns {{value?: unknown, error?: string}} Running `test` on the global regular expression. */
export const gTest = () => attempt(() => self.owner.re.test("x"));

/**
 * The language-member probes run as the writer (see `language-probes`): the writer holds a grant that can be
 * revoked, so it is handed a view of a member the object holds fixed, and what its hooks are handed is that view.
 * @module api_tests/api_test_data_member_reads/writer/writer
 */

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { types } from "node:util";
import { languageProbes } from "../language-probes.mjs";

/** @returns {{value?: unknown, error?: string}} The `Symbol.toStringTag` of `Map.prototype` replaced. */
export const b2MapTag = () => languageProbes.mapTag(self.owner);

/** @returns {{value?: unknown, error?: string}} `Object.prototype.toString` replaced. */
export const b2ObjToString = () => languageProbes.objToString(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.valueOf` replaced. */
export const b2DateValueOf = () => languageProbes.dateValueOf(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toString` replaced. */
export const b2DateToString = () => languageProbes.dateToString(self.owner);

/** @returns {{value?: unknown, error?: string}} `Date.prototype.toISOString` replaced. */
export const b2DateToISO = () => languageProbes.dateToISO(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.exec` replaced. */
export const b2ReExec = () => languageProbes.reExec(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.global` replaced. */
export const b2ReGlobal = () => languageProbes.reGlobal(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.flags` replaced. */
export const b2ReFlags = () => languageProbes.reFlags(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.source` replaced. */
export const b2ReSource = () => languageProbes.reSource(self.owner);

/** @returns {{value?: unknown, error?: string}} `RegExp.prototype.constructor` — the species — replaced. */
export const b2ReSpecies = () => languageProbes.reSpecies(self.owner);

/** @returns {{value?: unknown, error?: string}} `Error.prototype.name` replaced. */
export const b2ErrName = () => languageProbes.errName(self.owner);

/** @returns {{value?: unknown, error?: string}} `Error.prototype.toString` replaced. */
export const b2ErrToString = () => languageProbes.errToString(self.owner);

/** @returns {{value?: unknown, error?: string}} A method the writer added to `Map.prototype`, called with the view and with another `this` (N6). */
export const addedMethodOtherThis = () => languageProbes.addedMethodOtherThis(self.owner);

/** @returns {{value?: unknown, error?: string}} A member of another realm's `Map.prototype` the writer replaced. */
export const vmGetReplace = (vmRealm) => languageProbes.vmGetReplace(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} A getter the writer put on another realm's `Map.prototype`. */
export const vmAddedGetter = (vmRealm) => languageProbes.vmAddedGetter(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} A method the writer put on another realm's `Map.prototype`. */
export const vmAddedMethod = (vmRealm) => languageProbes.vmAddedMethod(self.owner, vmRealm);

/** @returns {{value?: unknown, error?: string}} Another realm's `Object.prototype.toString` replaced. */
export const vmObjToString = (vmRealm) => languageProbes.vmObjToString(self.owner, vmRealm);

/** Runs a function the caller hands over, as the module itself (I8). */
export const invoke = (fn) => fn();

/** Writes through what it is handed, as the module itself (I8). */
export const setOn = (value) => value.set("d2", 1);

/** Writes a member into what it is handed, as the module itself (I8). */
export const writeHanded = (value) => {
	value.handed = 1;
	return "ok";
};

/** @returns {{value?: unknown, error?: string}} The platform's `TextDecoder` taking the frozen member's bytes (I9: the writer is handed a view of a frozen member, which native code refuses). */
export const nativeDecode = () => attempt(() => new TextDecoder().decode(self.owner.cfg.bytes));

/** @returns {{value?: unknown, error?: string}} The platform's hash taking the frozen member's bytes (I9). */
export const nativeHash = () => attempt(() => createHash("sha1").update(self.owner.cfg.bytes).digest("hex").slice(0, 6));

/** @returns {{value?: unknown, error?: string}} `fs.writeFileSync` taking the frozen member's bytes (I9). */
export const nativeFsWrite = () => attempt(() => (writeFileSync(devNull, self.owner.cfg.bytes), "ok"));

/** @returns {{value?: unknown, error?: string}} `util.types` classifying the frozen member's bytes and map (I9). */
export const nativeTypes = () => attempt(() => `${types.isUint8Array(self.owner.cfg.bytes)}/${types.isMap(self.owner.cfg.map)}`);
