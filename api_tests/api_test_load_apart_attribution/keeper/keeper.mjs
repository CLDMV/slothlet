/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/keeper/keeper.mjs
 *	@Date: 2026-12-08T06:18:12-08:00 (1796739492)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T07:38:30-08:00 (1796744310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What this module kept of `kept` before the folder loaded, by member name. */
const held = {};

/**
 * Read a member of `kept` through `self` and keep what the read gave.
 * @param {string} key - The member's name.
 * @returns {boolean} True.
 */
export function take(key) {
	held[key] = self.kept[key];
	return true;
}

/**
 * Wait for `kept` to load: the load runs while this call waits for it.
 * @returns {Promise<boolean>} True.
 */
export async function settle() {
	await self.kept;
	return true;
}

/**
 * What the kept member answers now: its entries, as the loaded Map has them.
 * @param {string} key - The member's name.
 * @returns {Promise<string>} The entries, or what went wrong.
 */
export function ask(key) {
	const node = held[key];
	try {
		return node instanceof Map ? JSON.stringify([...node]) : "not-a-map";
	} catch (error) {
		return `threw:${error?.code ?? error?.name ?? "threw"}(${error?.details?.caller ?? "-"})`;
	}
}

/**
 * A fresh read of the denied member through `self`, as the check admitted it.
 * @returns {string} The outcome.
 */
export function fresh() {
	try {
		return self.kept.map.get("k");
	} catch (error) {
		return `${error?.code ?? "threw"}(${error?.details?.caller ?? "-"})`;
	}
}
