/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/writer/writer.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:57:08-08:00 (1796212628)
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
