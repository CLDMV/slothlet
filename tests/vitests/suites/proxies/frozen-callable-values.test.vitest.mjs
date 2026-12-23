/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/frozen-callable-values.test.vitest.mjs
 *	@Date: 2026-12-07T03:38:38-08:00 (1796643518)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:00:00-08:00 (1797112800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function or class a module froze, sealed or closed itself answers through the api as it does as plain JavaScript.
 *
 * @description
 * Each value is observed once as the module's own export, imported as plain JavaScript, and once read through the api:
 * what it reports as frozen, sealed and extensible, how its member is described, and how a write, a definition and a
 * delete of a member fare. The two records must be equal at top level and inside a run, in eager and lazy mode (a lazy
 * node read cold and after it loaded), on the async and live runtimes.
 * @module tests/vitests/suites/proxies/frozen-callable-values
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("tests/vitests/fixtures/frozen-callable-values/api");
const NAMES = ["frozenFn", "sealedFn", "closedFn", "FrozenClass", "SealedClass", "ClosedClass"];

let twins = 0;

/**
 * A fresh copy of the fixture's module, imported as plain JavaScript.
 * @returns {Promise<object>} Its namespace.
 */
const twin = () => import(`${pathToFileURL(join(BASE, "closed.mjs")).href}?plain-twin-${++twins}`);

/**
 * Run one attempt and record how it ended.
 * @param {Function} attempt - The attempt.
 * @returns {string} The error's kind, or "ok".
 */
function tried(attempt) {
	try {
		attempt();
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What a value reports and how it takes writes, as a record two values can be compared by.
 * @param {Function} value - The function or class.
 * @returns {object} The record.
 */
function observe(value) {
	const before = Object.getOwnPropertyDescriptor(value, "tag");
	const record = {
		frozen: Object.isFrozen(value),
		sealed: Object.isSealed(value),
		extensible: Object.isExtensible(value),
		configurable: before?.configurable,
		writable: before?.writable,
		setNew: tried(() => {
			value.added = 1;
		}),
		defineNew: tried(() => Object.defineProperty(value, "defined", { value: 2 })),
		setOwn: tried(() => {
			value.tag = "z";
		}),
		defineOwn: tried(() => Object.defineProperty(value, "tag", { value: "y" })),
		deleteOwn: tried(() => {
			delete value.tag;
		})
	};
	const after = Object.getOwnPropertyDescriptor(value, "tag");
	record.added = value.added;
	record.defined = value.defined;
	record.tagAfter = after?.value;
	record.keys = Reflect.ownKeys(value).filter((key) => typeof key === "string" && ["tag", "added", "defined"].includes(key));
	return record;
}

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const apis = [];

afterEach(async () => {
	while (apis.length) await apis.pop().slothlet.shutdown();
});

describe.each(matrix)("frozen, sealed and closed callable values ($mode/$runtime)", ({ mode, runtime }) => {
	const build = async () => {
		const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, silent: true, mode, runtime });
		apis.push(api);
		return api;
	};

	describe.each(NAMES)("%s", (name) => {
		it("answers as plain JavaScript at top level", async () => {
			const plain = observe((await twin())[name]);
			const api = await build();
			expect(observe(api.closed[name])).toEqual(plain);
		});

		it("answers as plain JavaScript inside a run", async () => {
			const plain = observe((await twin())[name]);
			const api = await build();
			const inRun = await api.slothlet.context.run({}, () => observe(api.closed[name]));
			expect(inRun).toEqual(plain);
		});

		it("answers as plain JavaScript once a lazy node has loaded", async () => {
			const plain = observe((await twin())[name]);
			const api = await build();
			await api.closed;
			typeof api.closed[name];
			expect(observe(api.closed[name])).toEqual(plain);
		});
	});
});
