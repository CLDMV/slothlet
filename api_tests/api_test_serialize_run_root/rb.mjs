/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_run_root/rb.mjs
 *	@Date: 2026-12-22T09:00:00-08:00 (1797958800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:26:38-08:00 (1798010798)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reads what the data gives through its `toJSON` and passes it to the other file, in the root module.
 * @module api_test_serialize_run_root/rb
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * What the data's `toJSON` gives, made here.
 * @param {string} [name="snap"] - The export's name.
 * @returns {object} The value (a view, while the permission system is on).
 */
export function make(name = "snap") {
	return self.data[name].toJSON();
}

/**
 * What a value shows this reader: its members, the keys and the JSON text.
 * @param {object} view - The value.
 * @returns {object} The answers.
 */
export function look(view) {
	return {
		read: { a: view.a, aOnly: view.aOnly, bOnly: view.bOnly, hidden: view.hidden, deep: view.deep?.hidden },
		has: { aOnly: "aOnly" in view, bOnly: "bOnly" in view },
		keys: Object.keys(view),
		json: JSON.stringify(view)
	};
}

/**
 * Pass what the data's `toJSON` gives, made here, to the other file as an argument.
 * @param {string} to - The other file.
 * @returns {object} What the other file sees.
 */
export function pass(to) {
	return self[to].look(make());
}

/**
 * What the data's JSON text is, read here.
 * @returns {object} What this file sees.
 */
export function own() {
	return look(self.data.snap);
}

/**
 * What the root's JSON text is, read here.
 * @returns {string} The root's JSON text.
 */
export function rootJson() {
	return JSON.stringify(self);
}

/**
 * What the root's own `toJSON` gives, made here, and passed to the other file.
 * @param {string} to - The other file.
 * @returns {object} What the other file sees of it.
 */
export function passRoot(to) {
	return self[to].look(self.toJSON());
}
