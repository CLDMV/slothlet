/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typed_array_callbacks/lib/probes.mjs
 *	@Date: 2026-12-01T10:40:02-08:00 (1796150402)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:09:43-08:00 (1796152183)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain values and probes for the typed-array callback suite: a `Uint8Array` and a `Float32Array`. Each
 * probe calls a member that calls back (`forEach`, `reduce`, `map`) through the member path (`u8.forEach(fn)`) and as a
 * brand call (`Uint8Array.prototype.forEach.call(u8, fn)`), and reports what the callback was handed: the values, the
 * indexes, and whether the array argument is the array the caller holds. The members are `%TypedArray%.prototype`'s,
 * so the calls also reach the `%TypedArray%` entry a typed array's own kind falls back to. The same probes run on the
 * plain values (the twin).
 * @module api_test_typed_array_callbacks.lib.probes
 */

/**
 * Run `fn` and report its answer, or the code of the error it threw.
 * @param {function(): *} fn - The probe.
 * @returns {{value: *}|{error: string}} The outcome.
 */
export function attempt(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: String(error?.code ?? error?.name ?? typeof error) };
	}
}

/**
 * The values, fresh.
 * @returns {{u8: Uint8Array, f32: Float32Array}} The values.
 */
export function makeValues() {
	return { u8: new Uint8Array([3, 1, 2]), f32: new Float32Array([0.5, 1.5]) };
}

/**
 * Run every probe on the typed arrays as the caller holds them.
 * @param {{u8: Uint8Array, f32: Float32Array}} values - The arrays as the caller holds them.
 * @returns {Record<string, object>} Each probe's outcome.
 */
export function probe(values) {
	const out = {};
	for (const [name, held] of Object.entries(values)) {
		const own = name === "u8" ? Uint8Array.prototype : Float32Array.prototype;
		const seen = [];
		const forEachFn = (value, index, array) => seen.push([value, index, array === held]);
		const reduceFn = (sum, value, index, array) => (seen.push([value, index, array === held]), sum + value);
		const mapFn = (value, index, array) => (seen.push([value, index, array === held]), value * 2);
		const run = (call) =>
			attempt(() => {
				seen.length = 0;
				const result = call();
				return { result: ArrayBuffer.isView(result) ? Array.from(result) : result, seen: [...seen] };
			});
		out[name + "MemberForEach"] = run(() => held.forEach(forEachFn));
		out[name + "BrandForEach"] = run(() => own.forEach.call(held, forEachFn));
		out[name + "MemberReduce"] = run(() => held.reduce(reduceFn, 0));
		out[name + "BrandReduce"] = run(() => own.reduce.call(held, reduceFn, 0));
		out[name + "MemberMap"] = run(() => held.map(mapFn));
		out[name + "BrandMap"] = run(() => own.map.call(held, mapFn));
	}
	return out;
}
