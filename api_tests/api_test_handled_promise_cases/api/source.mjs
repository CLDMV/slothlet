/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/api/source.mjs
 *	@Date: 2026-11-30T21:28:37-08:00 (1796102917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:05-08:00 (1796106725)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Promises a file hands back, handled by the file at different times or not at all. Plain functions, so the test runs
 * this same file as plain JavaScript for the count to compare with.
 * @module api_test_handled_promise_cases/source
 */
import vm from "node:vm";
import { Sub } from "../lib/cases.mjs";

const noop = () => {};

/** Handled at the file's top level, before any call. */
const atTop = Promise.reject(new Error("top"));
atTop.catch(noop);

let cache;
const sharedPromises = new Map();
let sharedHandledPromise;

export function handledEarly() {
	const p = Promise.reject(new Error("early"));
	p.catch(noop);
	return p;
}

export function handledAtTop() {
	return atTop;
}

export function handledByEarlierCall() {
	if (cache === undefined) {
		cache = Promise.reject(new Error("cache"));
		cache.catch(noop);
	}
	return cache;
}

export function handledLater() {
	const p = Promise.reject(new Error("later"));
	queueMicrotask(() => p.catch(noop));
	return p;
}

export function handledAfterReport() {
	const p = Promise.reject(new Error("after the report"));
	setTimeout(() => p.catch(noop), 20);
	return p;
}

export function awaitedByFile() {
	const p = Promise.reject(new Error("awaited"));
	(async () => {
		try {
			await p;
		} catch {
			// handled
		}
	})();
	return p;
}

export function handledByAll() {
	const p = Promise.reject(new Error("all"));
	Promise.all([p]).catch(noop);
	return p;
}

export function thenOnly() {
	const p = Promise.reject(new Error("then only"));
	p.then(noop);
	return p;
}

export function unhandled() {
	return Promise.reject(new Error("unhandled"));
}

export function shared(key) {
	if (!sharedPromises.has(key)) sharedPromises.set(key, Promise.reject(new Error(`shared ${key}`)));
	return sharedPromises.get(key);
}

export function sharedHandled() {
	if (sharedHandledPromise === undefined) {
		sharedHandledPromise = Promise.reject(new Error("shared handled"));
		sharedHandledPromise.catch(noop);
	}
	return sharedHandledPromise;
}

export function subclassHandled() {
	const p = Sub.reject(new Error("subclass"));
	p.catch(noop);
	return p;
}

export function subclassUnhandled() {
	return Sub.reject(new Error("subclass unhandled"));
}

export function vmHandled() {
	const context = vm.createContext({});
	const p = vm.runInContext("Promise.reject(new Error('vm'))", context);
	vm.runInContext("(p) => p.catch(() => {})", context)(p);
	return p;
}

export async function asyncHandled() {
	const p = Promise.reject(new Error("async"));
	p.catch(noop);
	return p;
}

export function handledInData() {
	const p = Promise.reject(new Error("in data"));
	p.catch(noop);
	return { promise: p };
}

export function unhandledInData() {
	return { promise: Promise.reject(new Error("in data unhandled")) };
}

export function fulfilled() {
	return Promise.resolve("value");
}
