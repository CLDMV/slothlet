/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/statics.mjs
 *	@Date: 2026-11-30T21:12:13-08:00 (1796101933)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:47-08:00 (1796104187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Objects } from "#helpers/intrinsics";
export default Objects.freeze([
	/** Atomics.load — dispatches on the typed array at argument 0 (read). */
	Objects.freeze({ host: "Atomics.load", wrap: "arg0-read" }),
	/** Atomics.store — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.store", wrap: "arg0-write" }),
	/** Atomics.add — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.add", wrap: "arg0-write" }),
	/** Atomics.sub — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.sub", wrap: "arg0-write" }),
	/** Atomics.and — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.and", wrap: "arg0-write" }),
	/** Atomics.or — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.or", wrap: "arg0-write" }),
	/** Atomics.xor — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.xor", wrap: "arg0-write" }),
	/** Atomics.exchange — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.exchange", wrap: "arg0-write" }),
	/** Atomics.compareExchange — dispatches on the typed array at argument 0 (write). */
	Objects.freeze({ host: "Atomics.compareExchange", wrap: "arg0-write" }),
	/** Atomics.isLockFree — dispatches on the typed array at argument 0 (read). */
	Objects.freeze({ host: "Atomics.isLockFree", wrap: "arg0-read" }),
	/** Atomics.wait — dispatches on the typed array at argument 0 (read). */
	Objects.freeze({ host: "Atomics.wait", wrap: "arg0-read" }),
	/** Atomics.waitAsync — dispatches on the typed array at argument 0 (read). */
	Objects.freeze({ host: "Atomics.waitAsync", wrap: "arg0-read" }),
	/** Atomics.notify — classified arg0-write even though it takes a SharedArrayBuffer, not a typed array. */
	Objects.freeze({ host: "Atomics.notify", wrap: "arg0-write" }),
	/** Atomics.pause — classified arg0-write even though it takes no typed array. */
	Objects.freeze({ host: "Atomics.pause", wrap: "arg0-write" }),
	/** Classifier — answers whether the value is an ArrayBuffer view without consulting the receiver's traps. */
	Objects.freeze({ host: "ArrayBuffer.isView", wrap: "classifier" }),
	/** Classifier — answers whether the value is an Error without consulting the receiver's traps; only present on newer engines — the registry skips missing keys. */
	Objects.freeze({ host: "Error.isError", wrap: "classifier" }),
	/** Classifier — answers its tag without consulting the receiver's traps. */
	Objects.freeze({ host: "Object.prototype.toString", wrap: "classifier" })
	// Array.isArray is deliberately not listed: it already sees through Proxies.
]);
