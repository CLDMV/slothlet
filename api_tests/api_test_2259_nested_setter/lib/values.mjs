/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/lib/values.mjs
 *	@Date: 2026-12-23T00:44:49-08:00 (1798015489)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T01:44:14-08:00 (1798019054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` module exports, made fresh on each call, and the changes the module makes to
 * them: a plain-JS twin the tests run the same code on to get the expected answers.
 */

const def = (object, descriptor) => Object.defineProperty(object, "p", { enumerable: true, configurable: true, ...descriptor });

/**
 * The names of the objects that take part in the torn rows.
 * @type {string[]}
 */
export const TORN = ["acc", "so", "gd", "rp", "rso", "go", "ro", "fz"];

/**
 * Make a fresh set of the module's values: each object holds `store: 1` and an accessor `p` that reads and writes it.
 * `acc` has both halves, `so` a setter only and `gd` a getter only. `rp`, `rso` and `go` start the same way as `acc`,
 * `so` and `gd`, and `ro` and `fz` as `acc`. `keep` and `kg` are never changed: a get-and-set and a getter-only
 * accessor the module keeps. `del` holds an accessor its file deleted while it loaded, and `plain` only data.
 * @returns {object} The values.
 */
export function makeValues() {
	const values = {};
	for (const name of ["acc", "rp", "ro", "fz", "keep"]) {
		const object = (values[name] = { store: 1 });
		def(object, {
			get() {
				return object.store;
			},
			set(value) {
				object.store = value;
			}
		});
	}
	for (const name of ["so", "rso"]) {
		const object = (values[name] = { store: 1 });
		def(object, {
			set(value) {
				object.store = value;
			}
		});
	}
	for (const name of ["gd", "go", "kg"]) {
		const object = (values[name] = { store: 1 });
		def(object, {
			get() {
				return object.store;
			}
		});
	}
	// An object whose accessor its file deletes while it loads: the build never sees it.
	const del = (values.del = { store: 1 });
	def(del, {
		set(value) {
			del.store = value;
		}
	});
	delete del.p;
	values.plain = { store: 1 };
	return values;
}

/**
 * What the module does on a call into its file: deletes the accessors of `acc`, `so` and `gd`, replaces those of `rp`,
 * `rso` and `go` with get-and-set ones whose setter stores the value times a hundred, makes `ro`'s a read-only data
 * member, and deletes `fz`'s and closes the object.
 * @param {object} values - The values.
 * @returns {void}
 */
export function takeDown(values) {
	delete values.acc.p;
	delete values.so.p;
	delete values.gd.p;
	for (const name of ["rp", "rso", "go"]) {
		const object = values[name];
		def(object, {
			get() {
				return object.store + 1000;
			},
			set(value) {
				object.store = value * 100;
			}
		});
	}
	def(values.ro, { value: 7, writable: false });
	delete values.fz.p;
	Object.preventExtensions(values.fz);
}

/**
 * The module gives `acc` a new accessor after it deleted the first: its setter stores the value times seven.
 * @param {object} values - The values.
 * @returns {void}
 */
export function reAdd(values) {
	const object = values.acc;
	def(object, {
		get() {
			return object.store;
		},
		set(value) {
			object.store = value * 7;
		}
	});
}

/**
 * What the values hold: each object's store, and what its `p` is (`-` none, `acc` an accessor, `v<value>` data).
 * @param {object} values - The values.
 * @returns {object} The state, by name.
 */
export function stateOf(values) {
	const state = {};
	for (const [name, object] of Object.entries(values)) {
		const described = Object.getOwnPropertyDescriptor(object, "p");
		state[name] = [object.store, described === undefined ? "-" : "value" in described ? `v${described.value}` : "acc"];
	}
	return state;
}
