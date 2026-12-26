/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/statics.mjs
 *	@Date: 2026-11-30T21:12:13-08:00 (1796101933)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:53-08:00 (1797751433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	{
		host: "Atomics",
		wrap: {
			/** Atomics.load — dispatches on the typed array at argument 0 (read). */
			load: "arg0-read",
			/** Atomics.store — dispatches on the typed array at argument 0 (write). */
			store: "arg0-write",
			/** Atomics.add — dispatches on the typed array at argument 0 (write). */
			add: "arg0-write",
			/** Atomics.sub — dispatches on the typed array at argument 0 (write). */
			sub: "arg0-write",
			/** Atomics.and — dispatches on the typed array at argument 0 (write). */
			and: "arg0-write",
			/** Atomics.or — dispatches on the typed array at argument 0 (write). */
			or: "arg0-write",
			/** Atomics.xor — dispatches on the typed array at argument 0 (write). */
			xor: "arg0-write",
			/** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
			exchange: "arg0-write",
			/** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
			compareExchange: "arg0-write",
			/** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
			isLockFree: "arg0-read",
			/** Atomics.wait — dispatches on the typed array at argument 0 (read). */
			wait: "arg0-read",
			/** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
			waitAsync: "arg0-read",
			/** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
			notify: "arg0-write",
			/** Atomics.pause — classified arg0-write even though it takes no typed array. */
			pause: "arg0-write"
		},
		getters: {},
		generic: []
	},
	{
		host: "ArrayBuffer",
		wrap: {
			/** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
			isView: "classifier"
		},
		getters: {},
		generic: []
	},
	{
		host: "Error",
		wrap: {
			/** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
			isError: "classifier"
		},
		getters: {},
		generic: []
	},
	{
		host: "Object.prototype",
		// Shipped off: the engine names a receiver as `#<Map>` in its error messages only while this member is the
		// language's own, so wrapping it changes error text for every object in the process. While it is off, a node over
		// a Date, an Error, a RegExp or a boxed primitive answers `[object Object]` here; a Map, a Set or a typed array keeps
		// its own tag. Removing this line turns the wrapper on.
		enabled: false,
		wrap: {
			/** Classifier — answers its tag without consulting the receiver's traps. */
			toString: "classifier"
		},
		getters: {},
		generic: []
	}
	// Array.isArray is deliberately not listed: it already sees through Proxies.
];
