/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/path-walk.mjs
 *	@Date: 2026-12-29T13:43:39-08:00 (1798580619)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:08-08:00 (1798825388)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared dotted-path walkers the suites re-declared per file.
 * @module tests/vitests/setup/path-walk
 */

/**
 * Walk a dotted path from a node, answering undefined past a missing hop.
 * @param {object} node - The node to walk from.
 * @param {string} dotted - The dotted path.
 * @returns {unknown} The reached node, or undefined.
 */
export function at(node, dotted) {
	let cur = node;
	for (const part of dotted.split(".")) {
		if (cur === undefined || cur === null) return undefined;
		cur = cur[part];
	}
	return cur;
}

/**
 * Walk a dotted path from an API proxy's plugins namespace.
 * @param {object} api - Slothlet API proxy.
 * @param {string} dotted - The dotted path below plugins.
 * @returns {unknown} The reached node, or undefined.
 */
export function atPlugins(api, dotted) {
	let cur = api.plugins;
	for (const part of dotted.split(".")) {
		if (cur === undefined || cur === null) return undefined;
		cur = cur[part];
	}
	return cur;
}

/**
 * Walk a dotted path from a root, answering undefined past a missing hop.
 * @param {object} root - The root to walk from.
 * @param {string} dotted - The dotted path.
 * @returns {unknown} The reached node, or undefined.
 */
export function reach(root, dotted) {
	let node = root;
	for (const key of dotted.split(".")) {
		if (node === null || node === undefined) return undefined;
		node = node[key];
	}
	return node;
}

/**
 * Walk a lazy tree, collecting one marker per node.
 * @param {unknown} node - The node to walk.
 * @param {string[]} keys - The child keys.
 * @param {boolean} lazy - Whether the tree loads lazily.
 * @param {string[]} out - The collector.
 * @param {number} depth - Remaining depth.
 * @returns {Promise<void>}
 */
export async function walk(node, keys, lazy, out, depth) {
	if (lazy) {
		try {
			await node;
		} catch {
			// A node that fails to load is reported as a namespace with nothing under it.
		}
	}
	let marker = null;
	if (typeof node === "function") {
		try {
			const result = await node();
			if (typeof result === "string") marker = result;
		} catch {
			// A namespace node is not callable.
		}
	}
	const at = keys.join(".");
	out.tree.push(marker === null ? at : `${at} -> ${marker}`);
	const recorded = out.api.slothlet.node(node)?.path?.join(".");
	if (recorded !== at) out.drift.push(`${at} records ${recorded}`);
	if (depth > 8) return;
	for (const key of Object.keys(node)) {
		if (key.startsWith("__")) continue;
		await walk(node[key], [...keys, key], lazy, out, depth + 1);
	}
}

/**
 * The holder of a dotted path's last segment, plus that segment.
 * @param {object} root - The root to walk from.
 * @param {string} at - The dotted path.
 * @returns {[object, string]} The holder and the last key.
 */
export function holderOf(root, at) {
	const keys = at.split(".");
	const last = keys.pop();
	return [keys.reduce((node, key) => node[key], root), last];
}

/**
 * Walk a dotted path from a root without missing-hop checks.
 * @param {object} root - The root to walk from.
 * @param {string} at - The dotted path.
 * @returns {unknown} The reached node.
 */
export const nodeAt = (root, at) => at.split(".").reduce((node, key) => node[key], root);

/**
 * Whether a folder node's value is a valid folder for the mode.
 * @param {unknown} value - The folder node's value.
 * @param {string} mode - "lazy" or eager.
 * @returns {boolean} Whether the value is a valid folder.
 */
export function isValidFolderType(value, mode) {
	if (mode === "lazy") {
		return typeof value === "function" || typeof value === "object";
	} else {
		return typeof value === "object";
	}
}
