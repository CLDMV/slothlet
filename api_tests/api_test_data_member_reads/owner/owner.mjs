/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_member_reads/owner/owner.mjs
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
 * @fileoverview The module whose frozen data object and regular expressions another module reads through `self`,
 * and the writer's own changes to them.
 * @module api_tests/api_test_data_member_reads/owner/owner
 */
import { self } from "@cldmv/slothlet/runtime";

/** A frozen data object holding built-in data members. */
export const cfg = Object.freeze({
	map: new Map([["a", 1]]),
	when: new Date(0),
	bytes: new Uint8Array(4)
});

/** The same members, unfrozen, for the comparison a reader without the write is held to. */
export const open = {
	map: new Map([["a", 1]]),
	when: new Date(0),
	bytes: new Uint8Array(4)
};

/** A global regular expression. */
export const re = /x/g;

/** A sticky regular expression. */
export const reY = /x/y;

/** A regular expression with neither flag. */
export const plain = /x/;

/** The map a getter on a frozen holder returns, and the getters' holders. */
export const getterMap = new Map([["a", 1]]);
/** A frozen holder whose map member is a getter. */
export const withGetter = Object.freeze({
	get map() {
		return getterMap;
	}
});
/** The same holder, unfrozen. */
export const openGetter = {
	get map() {
		return getterMap;
	}
};

/** A frozen holder whose prototype is a map the module owns. */
export const protoMap = Object.freeze(Object.create(new Map([["a", 1]])));

/**
 * What the owner holds now, as the owner sees it.
 * @returns {Record<string, *>} The owner's state.
 */
export const state = () => ({
	mapKeys: [...cfg.map.keys()].join(","),
	mapA: cfg.map.get("a"),
	whenTime: cfg.when.getTime(),
	bytes0: cfg.bytes[0],
	lastIndex: re.lastIndex,
	lastIndexY: reY.lastIndex,
	lastIndexPlain: plain.lastIndex,
	openKeys: [...open.map.keys()].join(",")
});

/**
 * Run a change and report its outcome.
 * @param {Function} change - The change.
 * @returns {{value?: unknown, error?: string}} What it gave, or the code it was refused with.
 */
const attempt = (change) => {
	try {
		return { value: change() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Change the owner's own data and regular expression through `self`, as the owner may.
 * @returns {Record<string, {value?: unknown, error?: string}>} The outcome of each.
 */
export const writeOwn = () => {
	const own = self.owner;
	return {
		mapSet: attempt(() => own.cfg.map.set("writer", 1)),
		dateSet: attempt(() => own.cfg.when.setTime(7)),
		bytesIndex: attempt(() => {
			own.cfg.bytes[0] = 9;
		}),
		openMapSet: attempt(() => own.open.map.set("writer", 1)),
		lastIndexWrite: attempt(() => {
			own.re.lastIndex = 2;
		}),
		exec: attempt(() => own.re.exec("axb"))
	};
};
