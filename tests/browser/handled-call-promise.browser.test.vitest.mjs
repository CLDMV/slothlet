/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/handled-call-promise.browser.test.vitest.mjs
 *	@Date: 2026-11-30T22:06:22-08:00 (1796105182)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call's rejected promise in a browser is reported as plain JavaScript reports the file's own promise,
 * except where the file handles it only with `await` (#745).
 *
 * @description
 * A browser has no promise hooks: slothlet tells a handler by its `Promise.prototype.then` patch. A handler the file
 * attaches with `.catch()` makes the promise the call hands back handled; a rejection nobody handles fires one
 * `unhandledrejection` event. An `await` in the file reacts without calling `then`, so it is not seen: dropping that call's
 * result fires one event where plain JavaScript fires none, the gap docs/BROWSER.md names.
 * @module tests/browser/handled-call-promise
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { handledPromiseManifest, handledPromiseRel } from "virtual:browser-fixture-manifest";

const CASES = ["handled", "awaited", "unhandled"];

/**
 * Run each case against an api object, counting the `unhandledrejection` events each fires.
 * @param {object} api - The api, or its plain twin.
 * @returns {Promise<Record<string, number>>} The events per case.
 */
async function countEvents(api) {
	const counts = {};
	let current = null;
	const listener = (event) => {
		event.preventDefault();
		counts[current]++;
	};
	window.addEventListener("unhandledrejection", listener);
	try {
		for (const name of CASES) {
			current = name;
			counts[name] = 0;
			api.source[name]();
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	} finally {
		window.removeEventListener("unhandledrejection", listener);
	}
	return counts;
}

const BASE = new URL("/" + handledPromiseRel + "/", location.origin).href;

let plain;
beforeAll(async () => {
	plain = await countEvents({ source: await import(/* @vite-ignore */ new URL("source.mjs", BASE).href) });
});

describe.each(["eager", "lazy"])("a call's promise in a browser > %s", (mode) => {
	let api;
	afterAll(async () => {
		await api?.slothlet.shutdown();
	});

	it("is reported as plain JavaScript reports it, except for a file that only awaits its promise", async () => {
		const mod = await import("@cldmv/slothlet");
		const slothlet = mod.default ?? mod.slothlet;
		api = await slothlet({
			base: BASE,
			loader: { platform: "browser", files: handledPromiseManifest, resolve: ({ path }) => new URL(path, BASE).href },
			mode,
			silent: true
		});
		const counts = await countEvents(api);
		expect(plain).toEqual({ handled: 0, awaited: 0, unhandled: 1 });
		expect(counts.handled).toBe(plain.handled);
		expect(counts.unhandled).toBe(plain.unhandled);
		// The documented gap: the file's `await` is not seen, so the call's promise is reported once.
		expect(counts.awaited).toBe(1);
	});
});
