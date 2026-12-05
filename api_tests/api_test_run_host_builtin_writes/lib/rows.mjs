/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_writes/lib/rows.mjs
 *	@Date: 2026-12-01T07:57:21-08:00 (1796140641)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:22:04-08:00 (1796142124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain tables for the run suite on the host's writes to built-in data values through `api`: the values
 * a file exports, and the writes made on them through the member path (`m.set(k, v)`) and as brand calls
 * (`Map.prototype.set.call(m, k, v)`), each read back both ways. The same functions run on plain values (the twin) and
 * on what slothlet hands out.
 * @module api_test_run_host_builtin_writes.lib.rows
 */

/** The `%TypedArray%` intrinsic. */
const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * A getter of a built-in prototype, as the language defines it.
 * @param {object} proto - The prototype.
 * @param {string|symbol} name - The accessor.
 * @returns {Function} The getter.
 */
const getterOf = (proto, name) => Object.getOwnPropertyDescriptor(proto, name).get;

/**
 * Run `fn` and report its answer, or the kind of error it threw.
 * @param {function(): *} fn - The step.
 * @returns {{value: *}|{threw: string}} The outcome.
 */
export function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { threw: error instanceof TypeError ? "TypeError" : String(error?.name ?? typeof error) };
	}
}

/**
 * The built-in data values a file exports, fresh.
 * @returns {{map: Map, set: Set, date: Date, bytes: Uint8Array, pattern: RegExp, view: DataView}} The values.
 */
export function makeData() {
	return {
		map: new Map([["a", 1]]),
		set: new Set([1]),
		date: new Date(0),
		bytes: new Uint8Array([3, 1, 4, 2]),
		pattern: new RegExp("a+", "g"),
		view: new DataView(new ArrayBuffer(4))
	};
}

/**
 * What the values hold, as plain data.
 * @param {ReturnType<typeof makeData>} data - The values.
 * @returns {object} Their state.
 */
export function stateOfData(data) {
	return {
		map: [...data.map],
		set: [...data.set],
		date: data.date.getTime(),
		bytes: [...data.bytes],
		pattern: [data.pattern.source, data.pattern.flags, data.pattern.lastIndex],
		view: [data.view.getUint8(0), data.view.getUint8(1), data.view.getUint8(2), data.view.getUint8(3)]
	};
}

/** Reads of a typed array, through the member path and as a brand call. */
const bytesRead = {
	read: (b) => b.join(","),
	brandRead: (b) => TypedArray.prototype.join.call(b, ",")
};

/** Reads of a data view, through the member path and as brand calls. */
const viewRead = {
	read: (v) => [v.getUint8(0), v.getUint8(1), v.getInt16(2)],
	brandRead: (v) => [DataView.prototype.getUint8.call(v, 0), DataView.prototype.getUint8.call(v, 1), DataView.prototype.getInt16.call(v, 2)]
};

/**
 * Writes to a built-in data value, each a member the family table classes as a write: through the member path and as
 * a brand call, and the reads made after it, through the member path and as brand calls.
 * @type {Record<string, {target: string, member: function(object): *, brand: function(object): *, read: function(object): *, brandRead: function(object): *}>}
 */
export const DATA_WRITES = {
	mapSet: {
		target: "map",
		member: (m) => m.set("k", 2) === m,
		brand: (m) => Map.prototype.set.call(m, "k", 2) === m,
		read: (m) => [m.get("k"), m.size],
		brandRead: (m) => [Map.prototype.get.call(m, "k"), getterOf(Map.prototype, "size").call(m)]
	},
	mapDelete: {
		target: "map",
		member: (m) => m.delete("a"),
		brand: (m) => Map.prototype.delete.call(m, "a"),
		read: (m) => [m.has("a"), m.size],
		brandRead: (m) => [Map.prototype.has.call(m, "a"), getterOf(Map.prototype, "size").call(m)]
	},
	mapClear: {
		target: "map",
		member: (m) => m.clear(),
		brand: (m) => Map.prototype.clear.call(m),
		read: (m) => m.size,
		brandRead: (m) => getterOf(Map.prototype, "size").call(m)
	},
	setAdd: {
		target: "set",
		member: (s) => s.add(9) === s,
		brand: (s) => Set.prototype.add.call(s, 9) === s,
		read: (s) => [s.has(9), s.size],
		brandRead: (s) => [Set.prototype.has.call(s, 9), getterOf(Set.prototype, "size").call(s)]
	},
	setDelete: {
		target: "set",
		member: (s) => s.delete(1),
		brand: (s) => Set.prototype.delete.call(s, 1),
		read: (s) => [s.has(1), s.size],
		brandRead: (s) => [Set.prototype.has.call(s, 1), getterOf(Set.prototype, "size").call(s)]
	},
	setClear: {
		target: "set",
		member: (s) => s.clear(),
		brand: (s) => Set.prototype.clear.call(s),
		read: (s) => s.size,
		brandRead: (s) => getterOf(Set.prototype, "size").call(s)
	},
	dateSetTime: {
		target: "date",
		member: (d) => d.setTime(42),
		brand: (d) => Date.prototype.setTime.call(d, 42),
		read: (d) => d.getTime(),
		brandRead: (d) => Date.prototype.getTime.call(d)
	},
	dateSetUTCFullYear: {
		target: "date",
		member: (d) => d.setUTCFullYear(2001),
		brand: (d) => Date.prototype.setUTCFullYear.call(d, 2001),
		read: (d) => d.getUTCFullYear(),
		brandRead: (d) => Date.prototype.getUTCFullYear.call(d)
	},
	bytesSet: {
		target: "bytes",
		member: (b) => b.set([9, 8], 1),
		brand: (b) => TypedArray.prototype.set.call(b, [9, 8], 1),
		...bytesRead
	},
	bytesFill: {
		target: "bytes",
		member: (b) => b.fill(5) === b,
		brand: (b) => TypedArray.prototype.fill.call(b, 5) === b,
		...bytesRead
	},
	bytesCopyWithin: {
		target: "bytes",
		member: (b) => b.copyWithin(0, 2) === b,
		brand: (b) => TypedArray.prototype.copyWithin.call(b, 0, 2) === b,
		...bytesRead
	},
	bytesSort: {
		target: "bytes",
		member: (b) => b.sort() === b,
		brand: (b) => TypedArray.prototype.sort.call(b) === b,
		...bytesRead
	},
	bytesReverse: {
		target: "bytes",
		member: (b) => b.reverse() === b,
		brand: (b) => TypedArray.prototype.reverse.call(b) === b,
		...bytesRead
	},
	bytesAtomicsStore: {
		target: "bytes",
		member: (b) => Atomics.store(b, 0, 6),
		brand: (b) => Atomics.store(b, 0, 6),
		...bytesRead
	},
	patternCompile: {
		target: "pattern",
		member: (r) => r.compile("b+", "i") === r,
		brand: (r) => RegExp.prototype.compile.call(r, "b+", "i") === r,
		read: (r) => [r.source, r.flags],
		brandRead: (r) => [getterOf(RegExp.prototype, "source").call(r), getterOf(RegExp.prototype, "flags").call(r)]
	},
	patternExec: {
		target: "pattern",
		member: (r) => r.exec("caab")?.[0],
		brand: (r) => RegExp.prototype.exec.call(r, "caab")?.[0],
		read: (r) => r.lastIndex,
		brandRead: (r) => r.lastIndex
	},
	viewSetUint8: {
		target: "view",
		member: (v) => v.setUint8(1, 7),
		brand: (v) => DataView.prototype.setUint8.call(v, 1, 7),
		...viewRead
	},
	viewSetInt16: {
		target: "view",
		member: (v) => v.setInt16(2, -2),
		brand: (v) => DataView.prototype.setInt16.call(v, 2, -2),
		...viewRead
	}
};

/**
 * The built-in data value a file exports as its default, fresh, under the name the file's node has.
 * @returns {{tags: Set}} The value.
 */
export function makeDefault() {
	return { tags: new Set(["a"]) };
}

/**
 * Writes to the built-in data value a file exports as its default, as {@link DATA_WRITES} has them.
 * @type {Record<string, {target: string, member: function(object): *, brand: function(object): *, read: function(object): *, brandRead: function(object): *}>}
 */
export const DEFAULT_WRITES = {
	tagsAdd: {
		target: "tags",
		member: (s) => s.add("b") === s,
		brand: (s) => Set.prototype.add.call(s, "b") === s,
		read: (s) => [...s],
		brandRead: (s) => [...Set.prototype.values.call(s)]
	},
	tagsDelete: {
		target: "tags",
		member: (s) => s.delete("a"),
		brand: (s) => Set.prototype.delete.call(s, "a"),
		read: (s) => [...s],
		brandRead: (s) => [...Set.prototype.values.call(s)]
	},
	tagsClear: {
		target: "tags",
		member: (s) => s.clear(),
		brand: (s) => Set.prototype.clear.call(s),
		read: (s) => [...s],
		brandRead: (s) => [...Set.prototype.values.call(s)]
	}
};

/** Every write, by name. */
const ROWS = { ...DATA_WRITES, ...DEFAULT_WRITES };

/**
 * Make one write on `data` (`how`: `"member"` or `"brand"`) and read it back both ways.
 * @param {object} data - What holds the values, plain or as slothlet hands it out (`api.data` or `self.data`, `api` or `self` for a default export).
 * @param {string} name - A {@link DATA_WRITES} or {@link DEFAULT_WRITES} key.
 * @param {"member"|"brand"} how - How the write is made.
 * @returns {{result: object, read: object, brandRead: object}} The write's outcome and the reads after it.
 */
export function writeData(data, name, how) {
	const row = ROWS[name];
	const result = outcome(() => row[how](data[row.target]));
	return readData(data, name, result);
}

/**
 * Read one write's value back both ways.
 * @param {object} data - The values.
 * @param {string} name - A {@link DATA_WRITES} or {@link DEFAULT_WRITES} key.
 * @param {object} [result] - The write's outcome, to report with the reads.
 * @returns {{result: object, read: object, brandRead: object}} The reads.
 */
export function readData(data, name, result) {
	const row = ROWS[name];
	return { result, read: outcome(() => row.read(data[row.target])), brandRead: outcome(() => row.brandRead(data[row.target])) };
}
