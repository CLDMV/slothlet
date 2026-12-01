/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/lib/constructs.mjs
 *	@Date: 2026-11-30T21:17:32-08:00 (1796102252)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:26-08:00 (1796103206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Construction rows: a typed array, a `DataView` or a `Date` built over another module's value, with
 * the constructor taken from the global, handed over by the owner, or read off the owner's value.
 * @module api_tests/api_test_builtin_brand/lib/constructs
 */

import { types } from "node:util";
import { MAKE, outcome, shape } from "./brand-rows.mjs";

/**
 * The construction rows. `op`: `"share"` builds over a buffer, reads, lets the owner write, reads again, writes;
 * `"copy"` builds from a typed array and writes the copy; `"subclass"` builds with a subclass of the constructor;
 * `"foreign"` builds with `Reflect.construct` and a foreign `new.target`; `"date"` builds a `Date` from a `Date`.
 * @type {Array<{id: string, ctor: string, kind: string, op: string}>}
 */
export const CONSTRUCT_ROWS = [
	{ ctor: "Uint8Array", kind: "ab", op: "share" },
	{ ctor: "Uint8Array", kind: "sab", op: "share" },
	{ ctor: "DataView", kind: "ab", op: "share" },
	{ ctor: "DataView", kind: "sab", op: "share" },
	{ ctor: "Uint8Array", kind: "u8", op: "copy" },
	{ ctor: "Uint8Array", kind: "ab", op: "subclass" },
	{ ctor: "DataView", kind: "ab", op: "subclass" },
	{ ctor: "Uint8Array", kind: "ab", op: "foreign" },
	{ ctor: "DataView", kind: "ab", op: "foreign" },
	{ ctor: "Date", kind: "date", op: "date" },
	{ ctor: "Date", kind: "date", op: "subclass" }
].map((row) => ({ ...row, id: `${row.op}: new ${row.ctor}(${row.kind})` }));

/**
 * Read byte `index` of a built view.
 * @param {object} view - A typed array or `DataView`.
 * @param {number} index - The byte.
 * @returns {number} The byte.
 */
function readByte(view, index) {
	return typeof view.getUint8 === "function" ? view.getUint8(index) : view[index];
}

/**
 * Write byte `index` of a built view.
 * @param {object} view - A typed array or `DataView`.
 * @param {number} index - The byte.
 * @param {number} byte - The value.
 * @returns {number} The value.
 */
function writeByte(view, index, byte) {
	"use strict";
	if (typeof view.setUint8 === "function") view.setUint8(index, byte);
	else view[index] = byte;
	return byte;
}

/**
 * Run one construction row.
 * @param {object} row - A row of {@link CONSTRUCT_ROWS}.
 * @param {object} env - `{ target(), ctor(name), poke(index, byte), reset(), state() }`, each sync or async.
 * @returns {Promise<object>} Plain data: every step's outcome and the owner's state afterwards.
 */
export async function constructRow(row, env) {
	await env.reset();
	const target = await env.target();
	const C = await env.ctor(row.ctor);
	const out = {};
	let built;
	const build = async (make) => {
		out.built = await outcome(() => {
			built = make();
			return { real: !types.isProxy(built), isView: ArrayBuffer.isView(built) };
		});
	};
	switch (row.op) {
		case "share": {
			await build(() => new C(target));
			if (built === undefined) break;
			out.first = await outcome(() => readByte(built, 0));
			await env.poke(0, 42);
			out.live = await outcome(() => readByte(built, 0));
			if (!row.noWrite) out.write = await outcome(() => writeByte(built, 1, 77));
			break;
		}
		case "copy": {
			await build(() => new C(target));
			if (built === undefined) break;
			out.values = await outcome(() => Array.from(built));
			if (!row.noWrite) out.write = await outcome(() => writeByte(built, 0, 99));
			break;
		}
		case "subclass": {
			class Sub extends C {}
			await build(() => new Sub(target));
			if (built === undefined) break;
			out.isSub = built instanceof Sub;
			out.value = row.ctor === "Date" ? await outcome(() => built.getTime()) : await outcome(() => readByte(built, 0));
			break;
		}
		case "foreign": {
			function Foreign() {}
			Foreign.prototype = Object.create(C.prototype);
			await build(() => Reflect.construct(C, [target], Foreign));
			if (built === undefined) break;
			out.proto = Object.getPrototypeOf(built) === Foreign.prototype;
			break;
		}
		case "date": {
			await build(() => new C(target));
			if (built === undefined) break;
			out.time = await outcome(() => built.getTime());
			break;
		}
		default:
			throw new Error(`unknown op ${row.op}`);
	}
	out.state = await env.state();
	return out;
}

/**
 * The plain twin of a construction row: the owner's value made here, the global constructor, no slothlet.
 * @param {object} row - A row of {@link CONSTRUCT_ROWS}.
 * @returns {Promise<object>} What {@link constructRow} gives.
 */
export function constructTwin(row) {
	let value;
	return constructRow(row, {
		target: () => value,
		ctor: (name) => globalThis[name],
		poke: (index, byte) => {
			(ArrayBuffer.isView(value) ? value : new Uint8Array(value))[index] = byte;
		},
		reset: () => {
			value = MAKE[row.kind]();
		},
		state: () => shape(value)
	});
}

/**
 * A module's construction rows over its `self`.
 * @param {object} self - The module's `self`.
 * @returns {{run: Function}} `run(spec)` with `spec = { row, source }`; `source` is `"global"`, `"handed"` (the
 * owner's constructors) or `"fromValue"` (`constructor` read off the owner's value).
 */
export function constructsFor(self) {
	return {
		async run({ row, source }) {
			return constructRow(row, {
				target: () => self.owner[row.kind],
				ctor: async (name) => {
					if (source === "global") return globalThis[name];
					if (source === "fromValue")
						return name === "Date"
							? self.owner.date.constructor
							: name === "DataView"
								? self.owner.dv.constructor
								: self.owner.u8.constructor;
					return (await self.owner.constructors())[name];
				},
				poke: (index, byte) => self.owner.poke(row.kind === "u8" ? "u8" : row.kind, index, byte),
				reset: () => self.owner.reset(row.kind),
				state: () => self.owner.state(row.kind)
			});
		}
	};
}
