/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_outside_change/lib/state.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Objects with an accessor `me` that two files of the api folder reach: one exports them, the other
 * changes them. `make` builds a fresh set and the changes, for the api (which reads it from `globalThis.__S1823`) and
 * for its plain-JS twin.
 */

/**
 * A fresh set of objects and the changes to them. Each object holds `store` and an accessor `me`: `gs` has both halves,
 * `so` a setter only and `go` a getter only. A setter that runs notes which one it is in `log`.
 * @returns {{objects: object, log: string[], change: function(string, string): void}} The set.
 */
export function make() {
	const log = [];
	const objects = {};
	const define = (object, descriptor) => Object.defineProperty(object, "me", { enumerable: true, configurable: true, ...descriptor });
	const halves = (object, kind, name, factor) => {
		const get = () => object.store;
		const set = (value) => {
			log.push(name);
			object.store = value * factor;
		};
		return { get: kind === "so" ? undefined : get, set: kind === "go" ? undefined : set };
	};
	for (const kind of ["gs", "so", "go"]) {
		const object = (objects[kind] = { store: 1 });
		define(object, halves(object, kind, "old", 3));
	}
	const changes = {
		deleted: (object) => {
			delete object.me;
		},
		replaced: (object, kind) => define(object, halves(object, kind, "new", 7)),
		data: (object) => Object.defineProperty(object, "me", { value: 7, writable: true, enumerable: true, configurable: true }),
		"read-only data": (object) => Object.defineProperty(object, "me", { value: 8, writable: false, enumerable: true, configurable: true })
	};
	return { objects, log, change: (kind, how) => changes[how](objects[kind], kind) };
}
