/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-frames.test.vitest.mjs
 *	@Date: 2026-11-30T23:47:54-08:00 (1796111274)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:54:23-08:00 (1796111663)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A brand-patch registry wrapper's frame stands for the built-in member it wraps: frame placement passes
 * it over as it passes over a builtin's frame, which has no location.
 *
 * @description
 * Before the registry, a job only the engine and Node ran (a bound built-in a module queued) shows no code of anyone's
 * between the access and the job's start, and the access is refused as unaccounted. A registry wrapper is a JavaScript
 * function with a location. Read as slothlet's own frame it would make such a job look like slothlet's resumed work,
 * and the access would go through. These rows hold the stack a record sees under a queued brand call
 * (`Map.prototype.get.bind(front, k)`, `Date.prototype.getTime.bind(front)`) to the stack a trap sees under the same
 * job queued through `Reflect.get`: the same frames, the same gaps, and an outermost builtin either way.
 *
 * They also hold which registry file frame placement takes as the registry's: its own copy's, or a copy's inside a
 * package named `@cldmv/slothlet`, never any other file a registry on the global names.
 * @module tests/vitests/suites/builtins/registry-frames
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import "#helpers/intrinsics";
import {
	isFrameworkPath,
	isRegistryPath,
	runtime_captureFrames,
	runtime_acceptedRegistryPath,
	toComparablePath
} from "#handlers/frame-placement";

const REGISTRY = Symbol.for("cldmv.slothlet.builtins");
const ROOT = path.join(process.cwd(), "tmp", `registry-frames-${process.pid}`);

let registry;
let token;
beforeAll(() => {
	registry = globalThis[REGISTRY];
	token = registry.acquire();
});
afterAll(() => {
	registry.release(token);
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The frames a capture yields, as frame placement reads them, past the first (the capturing function's own).
 * @param {object} capture - A `runtime_captureFrames` result.
 * @returns {{frames: Array<object>, lean: Array<object>, trailingGap: boolean}} What a walker reads.
 */
function described(capture) {
	const shape = (frame) => ({ path: frame.path, gap: Boolean(frame.gap), framework: isFrameworkPath(frame.path) });
	return {
		frames: [...capture].slice(1).map(shape),
		lean: [...capture.lean()].slice(1).map(shape),
		trailingGap: capture.trailingGap,
		registryFrames: [...capture].filter((frame) => isRegistryPath(frame.path)).length
	};
}

/**
 * Queue a job and resolve with what the code it reaches saw on the stack.
 * @param {function(function(object): void): {job: Function}} make - Builds the job; its argument records a capture.
 * @param {string} how - `"microtask"`, `"timeout"` or `"then"`.
 * @returns {Promise<object>} The capture, described.
 */
function seen(make, how) {
	return new Promise((resolve, reject) => {
		const job = make((capture) => resolve(described(capture)));
		if (how === "microtask") queueMicrotask(job);
		else if (how === "timeout") setTimeout(job);
		else Promise.resolve().then(job).catch(reject);
	});
}

/** A front over a real Map whose record captures the stack under a brand call. */
const mapFront = (record) =>
	registry.front(
		new Map([["k", 1]]),
		{},
		{
			call(key) {
				if (key !== "Map.prototype.get") return registry.UNHANDLED;
				record(runtime_captureFrames(32));
				return 1;
			},
			kind: () => "Map"
		}
	);

/** A front over a real Date whose record captures the stack under a brand call. */
const dateFront = (record) =>
	registry.front(
		new Date(0),
		{},
		{
			call(key) {
				if (key !== "Date.prototype.getTime") return registry.UNHANDLED;
				record(runtime_captureFrames(32));
				return 0;
			},
			kind: () => "Date"
		}
	);

/** A plain Proxy whose get trap captures the stack. */
const trapped = (target, record) =>
	new Proxy(target, {
		get(object, key) {
			record(runtime_captureFrames(32));
			return Reflect.get(object, key, object);
		}
	});

describe("builtins > registry frames", () => {
	it("the wrappers are installed, and the registry's file is no framework path", () => {
		expect(registry.status().installed).toBe(true);
		expect(registry.isWrapper(Map.prototype.get)).toBe(true);
		const file = toComparablePath(registry.file);
		expect(isRegistryPath(file)).toBe(true);
		expect(isFrameworkPath(file)).toBe(false);
	});

	for (const how of ["microtask", "timeout", "then"]) {
		it(`a queued Map.prototype.get through a wrapper reads as Reflect.get does (${how})`, async () => {
			const brand = await seen((record) => Map.prototype.get.bind(mapFront(record), "k"), how);
			const reflect = await seen((record) => {
				const proxy = trapped(new Map([["k", 1]]), record);
				return Reflect.get.bind(null, proxy, "size", proxy);
			}, how);
			expect(brand.registryFrames).toBe(0);
			expect(brand.frames).toEqual(reflect.frames);
			expect(brand.lean).toEqual(reflect.lean);
			expect(brand.trailingGap).toBe(reflect.trailingGap);
			expect(brand.trailingGap || brand.frames.some((frame) => frame.gap)).toBe(true);
		});

		it(`a queued Date.prototype.getTime through a wrapper reads as Reflect.get does (${how})`, async () => {
			const brand = await seen((record) => Date.prototype.getTime.bind(dateFront(record)), how);
			const reflect = await seen((record) => {
				const proxy = trapped(new Date(0), record);
				return Reflect.get.bind(null, proxy, "getTime", proxy);
			}, how);
			expect(brand.registryFrames).toBe(0);
			expect(brand.frames).toEqual(reflect.frames);
			expect(brand.lean).toEqual(reflect.lean);
			expect(brand.trailingGap).toBe(reflect.trailingGap);
		});
	}
});

describe("builtins > registry frames > which registry file is taken", () => {
	/**
	 * Write a package with a registry file in it.
	 * @param {string} name - The folder.
	 * @param {string} packageName - Its package.json name.
	 * @param {string} file - The registry file's path below the package.
	 * @returns {string} The file's URL.
	 */
	function plant(name, packageName, file) {
		const dir = path.join(ROOT, name);
		mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
		writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: packageName }));
		writeFileSync(path.join(dir, file), "export {};\n");
		return pathToFileURL(path.join(dir, file)).href;
	}

	it("takes this copy's own registry file", () => {
		expect(runtime_acceptedRegistryPath(registry.file)).toBe(toComparablePath(registry.file));
	});

	it("takes another copy's registry file inside a package named @cldmv/slothlet", () => {
		const file = plant("copy", "@cldmv/slothlet", "dist/lib/helpers/builtins-registry.mjs");
		expect(runtime_acceptedRegistryPath(file)).toBe(toComparablePath(file));
	});

	it("refuses a registry file inside any other package", () => {
		const file = plant("other", "not-slothlet", "dist/lib/helpers/builtins-registry.mjs");
		expect(runtime_acceptedRegistryPath(file)).toBe(null);
	});

	it("refuses a file that is not a registry file, and anything that is no path", () => {
		const file = plant("named", "@cldmv/slothlet", "src/module.mjs");
		expect(runtime_acceptedRegistryPath(file)).toBe(null);
		expect(runtime_acceptedRegistryPath("")).toBe(null);
		expect(runtime_acceptedRegistryPath(undefined)).toBe(null);
		expect(runtime_acceptedRegistryPath(42)).toBe(null);
	});
});
