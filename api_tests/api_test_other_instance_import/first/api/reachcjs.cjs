/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/first/api/reachcjs.cjs
 *	@Date: 2026-12-07T04:48:21-08:00 (1796647701)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:00:16-08:00 (1796648416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A CommonJS api file of the first instance: imports a file by a URL it is given with `import()`, and
 * reads or writes the state that file holds.
 * @module api_tests/api_test_other_instance_import/first/api/reachcjs
 */

/**
 * Import a store file by a URL and read its state, writing it first when `write` is given.
 * @param {string} url - The store file's URL.
 * @param {string} [write] - A value to write into the store.
 * @returns {Promise<{value: string, counter: number}>} The store's state after the write.
 */
async function store(url, write) {
	const mod = await import(url);
	if (typeof write === "string") {
		mod.state.value = write;
		mod.bump();
	}
	return { value: mod.state.value, counter: mod.state.counter };
}

module.exports = { store };
