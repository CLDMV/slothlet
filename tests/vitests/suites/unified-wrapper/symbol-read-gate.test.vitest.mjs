/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/symbol-read-gate.test.vitest.mjs
 *	@Date: 2026-12-13T12:57:39-08:00 (1797195459)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T12:57:39-08:00 (1797195459)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A symbol read on a node answers as the plain value does, and the decision before it runs none of the value's
 * code (#1377): an unloaded node's symbol reads answer as the unloaded node answers on `next`, and a module's own
 * Proxy is read through its get trap, as a plain read of it is — no `has` and no descriptor ask of the value
 * before the read.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_symbol_unloaded");

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {string} What it answered, or the error's constructor name and message.
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return `throw:${error?.constructor?.name}: ${String(error?.message ?? error).slice(0, 80)}`;
	}
}

/**
 * One read of a node or a plain value, as the rows compare them.
 * @param {object} target - The node, or the plain value.
 * @param {symbol} sym - The symbol read.
 * @returns {string} What the read answered.
 */
function readSymbol(target, sym) {
	const answer = attempt(() => target[sym]);
	if (answer === undefined) return "undefined";
	if (typeof answer === "function") return `fn:${answer.name}`;
	return String(answer);
}

describe.each(getMatrixConfigs({}))("a symbol read answers as the plain value does (#1377) > $name", ({ config }) => {
	/** @type {object|undefined} The composed api. */
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("the unloaded node's symbol reads answer as they do on next, and a loaded one's as the plain value's", async () => {
		api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true });
		const node = api.ns;
		// A symbol the value holds or inherits is read; any other symbol is not one, and the read answers
		// undefined in every config, as it does on `next`.
		expect(readSymbol(node, Symbol.iterator)).toBe("undefined");
		expect(readSymbol(node, Symbol.toPrimitive)).toBe("undefined");
		expect(readSymbol(node, Symbol("r"))).toBe("undefined");
		// The node is not iterable, as neither the unloaded node nor the folder's plain members are.
		expect(attempt(() => String(Array.from(node).length))).toBe("0");
		// String(): the loaded node answers as the plain value does; the unloaded node answers as it does on
		// `next` (the wrapper's own function answer), never a throw.
		const expected = config.mode === "lazy" ? "function () { [native code] }" : "[object Object]";
		expect(attempt(() => String(node))).toBe(expected);
		expect(attempt(() => `${node}`)).toBe(expected);
	});
});

describe.each(getMatrixConfigs({}))("a module's own Proxy answers through its get trap (#1377) > $name", ({ config }) => {
	/** @type {object|undefined} The composed api. */
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("a symbol read and String() run the same traps a plain read runs", async () => {
		api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true });
		// The module's Proxy, written inside a plain object at runtime — the conn node fronts it as its value,
		// and its log is shared through the module record — so the node and the plain Proxy are the same
		// object's two readers.
		const mod = await import(path.join(FIXTURE, "base", "nested.mjs"));
		api.extra = { conn: mod.conn };
		/**
		 * Run the steps on one reader and report the traps each ran.
		 * @param {object} target - The node, or the plain Proxy.
		 * @returns {{iterator: string, iteratorLog: string[], string: string, stringLog: string[]}} The answers and the trap logs.
		 */
		const steps = (target) => {
			mod.log.length = 0;
			const iterator = attempt(() => readSymbol(target, Symbol.iterator));
			const iteratorLog = mod.log.slice();
			mod.log.length = 0;
			const string = attempt(() => String(target));
			const stringLog = mod.log.slice();
			return { iterator, iteratorLog, string, stringLog };
		};
		const throughNode = steps(api.extra.conn);
		const plain = steps(mod.conn);
		// The symbol read answers as the plain read does and runs exactly the traps it runs: only the get trap,
		// no `has` and no descriptor ask of the value before or instead of it.
		expect(throughNode.iterator).toEqual(plain.iterator);
		expect(throughNode.iteratorLog).toEqual(plain.iteratorLog);
		// String() answers as it does on the plain Proxy, and runs no `has` of the value's either (the gated
		// read path asks the value's own descriptors as any member read of it does).
		expect(throughNode.string).toEqual(plain.string);
		expect(throughNode.stringLog).not.toContain("has");
	});
});
