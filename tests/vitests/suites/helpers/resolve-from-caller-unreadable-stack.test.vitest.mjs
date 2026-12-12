/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/resolve-from-caller-unreadable-stack.test.vitest.mjs
 *	@Date: 2026-11-29T22:49:33-08:00 (1796021373)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:02:24-08:00 (1796022144)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Resolver when the call stack cannot be read with slothlet's own formatter.
 *
 * @description
 * The resolver reads the whole stack (no frame limit). When slothlet's own realm has its frame budget fixed in place and
 * no new realm can be made, that read cannot be trusted (see stack-read-settings), and the resolver refuses with a
 * TypeError rather than guess the caller's folder.
 * @module tests/vitests/suites/helpers/resolve-from-caller-unreadable-stack
 */

import { describe, it, expect, vi, afterEach } from "vitest";

const NativeError = globalThis.Error;
const NativeTypeError = globalThis.TypeError;

afterEach(() => {
	vi.resetModules();
});

describe("Resolver > a stack that cannot be read", () => {
	it("refuses to resolve a relative path instead of guessing the caller's folder", async () => {
		let allow = true;
		const saved = Object.getOwnPropertyDescriptor(process, "getBuiltinModule");
		const real = process.getBuiltinModule;
		Object.defineProperty(process, "getBuiltinModule", {
			...saved,
			value: (id) => {
				if (id !== "node:vm") return real(id);
				const vm = real("node:vm");
				// The rest of vm stays as it is: other files of slothlet take it as they load.
				return {
					...vm,
					createContext: (...args) => {
						if (!allow) throw new NativeError("no more contexts");
						return vm.createContext(...args);
					}
				};
			}
		});
		let stackRead, Resolver;
		try {
			vi.resetModules();
			stackRead = await import("#helpers/stack-read");
			({ Resolver } = await import("#helpers/resolve-from-caller"));
		} finally {
			Object.defineProperty(process, "getBuiltinModule", saved);
		}
		const resolver = new Resolver(null);
		expect(resolver.resolvePathFromCaller("./x")).toEqual(expect.any(String));

		const RealmError = stackRead.unreadError(2).constructor;
		expect(RealmError).not.toBe(NativeError);
		Object.defineProperty(RealmError, "stackTraceLimit", { value: 1, writable: false, configurable: false });
		allow = false;
		expect(() => resolver.resolvePathFromCaller("./x")).toThrow(NativeTypeError);
		expect(() => resolver.resolvePathFromCaller("./x")).toThrow(/could not read the call stack/);
	});
});
