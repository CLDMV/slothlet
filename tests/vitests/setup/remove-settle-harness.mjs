/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/remove-settle-harness.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the rows about what removing a module leaves behind share: the fixture folders, the two
 * configurations, an instance with its ownership manager, and a recorder for the lifecycle events.
 *
 * @description
 * Fixture (written at run time): the base has `tree/first/cns/cns.mjs` (a default function answering "cns" and `y` answering
 * "cy") and `tree/first/deep.mjs`. The module folders are:
 * - `x1`, `x2`: mounted at `extra`, a `leaf` function, a `z` function and a `sub/inner` function ("l<n>", "z<n>", "i<n>").
 * - `a1`, `a2`: mounted at `tree.first`, a `cns/cns.mjs` default function answering "m<n>" with a member `y<n>`.
 * - `e1`, `e2`: mounted at `extra`, a `cns` folder with the single member `e<n>` and no function of its own.
 * - `f1`, `f2`: mounted at `extra`, a `cns/cns.mjs` default function answering "f<n>", so `extra.cns` is a function.
 *
 * @module tests/vitests/setup/remove-settle-harness
 */

import { beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "./test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

let root = null;
let base = null;

/**
 * Write a file under the fixture root.
 * @param {string} file - The path under the root.
 * @param {string} text - The file's text.
 * @returns {void}
 */
function put(file, text) {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
	writeFileSync(path.join(root, file), text);
}

/**
 * A module file exporting one named function that answers `text`.
 * @param {string} name - The function's name.
 * @param {string} text - What it answers.
 * @returns {string} The file's text.
 */
function named(name, text) {
	return `export function ${name}() {\n\treturn "${text}";\n}\n`;
}

/**
 * A module file whose default export is a function answering `text`, with optional named members.
 * @param {string} text - What the default function answers.
 * @param {string} [members] - Further exports.
 * @returns {string} The file's text.
 */
function callable(text, members = "") {
	return `export default function () {\n\treturn "${text}";\n}\n${members}`;
}

/**
 * Write the fixture folders before the rows run, and remove them after.
 * @param {string} label - The name of the temporary folder.
 * @returns {void}
 */
export function useFixtures(label) {
	beforeAll(() => {
		root = makeTestTmpDirSync(label);
		base = path.join(root, "api");
		put("api/tree/first/cns/cns.mjs", callable("cns", named("y", "cy")));
		put("api/tree/first/deep.mjs", named("deep", "deep"));
		for (const n of ["1", "2"]) {
			put(`x${n}/leaf.mjs`, named("leaf", `l${n}`));
			put(`x${n}/z.mjs`, named("z", `z${n}`));
			put(`x${n}/sub/inner.mjs`, named("inner", `i${n}`));
			put(`a${n}/first/cns/cns.mjs`, callable(`m${n}`, named(`y${n}`, `y${n}`)));
			put(`e${n}/cns/e${n}.mjs`, named(`e${n}`, `e${n}`));
			put(`f${n}/cns/cns.mjs`, callable(`f${n}`));
		}
	});

	afterAll(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});
}

/** The two configurations every row runs under: the first with the allow policy, the second with the deny policy and the owner grant. */
export const CONFIGS = [
	{
		name: "eager/async/permissions on (allow)",
		config: { mode: "eager", runtime: "async", permissions: { mode: "on", policy: "allow", rules: [] } }
	},
	{
		name: "lazy/live/permissions on (deny)",
		config: {
			mode: "lazy",
			runtime: "live",
			permissions: { mode: "on", policy: "deny", owner: true, rules: [{ caller: "tree.**", target: "tree.**", effect: "allow" }] }
		}
	}
];

/**
 * Boot an instance on the fixture base, with the first level of the tree loaded.
 * @param {object} config - One of {@link CONFIGS}.
 * @returns {Promise<{api: object, ownership: object, shut: () => Promise<void>}>} The instance, its ownership manager and its shutdown.
 */
export async function boot(config) {
	const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
	await api.tree.first.cns;
	return { api, ownership: resolveWrapper(api.tree).____slothlet.handlers.ownership, shut: () => api.slothlet.shutdown() };
}

/**
 * Add a fixture folder.
 * @param {object} api - The api.
 * @param {string} mount - The api path to add at.
 * @param {string} folder - The fixture folder (`x1`, or `a1/first` for a folder whose files sit one level down).
 * @param {string} id - The module ID.
 * @param {string} [mode] - The collision mode; omit for the default.
 * @returns {Promise<void>}
 */
export async function addFolder(api, mount, folder, id, mode) {
	await api.slothlet.api.add(mount, path.join(root, folder), { id, ...(mode === undefined ? {} : { collision: { mode } }) });
}

/**
 * Record the public `impl:removed` and `impl:changed` events as `{ type, path, module }`, with a reading made at the moment
 * each event arrived.
 * @param {object} api - The api.
 * @param {(event: {type: string, path: string}) => unknown} [look] - What to read when an event arrives.
 * @returns {{events: object[], reads: unknown[], paths: (type: string) => string[]}} The recorder.
 */
export function record(api, look = () => undefined) {
	const events = [];
	const reads = [];
	for (const type of ["removed", "changed"])
		api.slothlet.lifecycle.on(`impl:${type}`, (data) => {
			const event = { type, path: data.path.join("."), module: String(data.module) };
			events.push(event);
			reads.push(look(event));
		});
	return { events, reads, paths: (type) => events.filter((event) => event.type === type).map((event) => event.path) };
}

/**
 * What calling a function answers once it has settled, or `throws` when the call throws or rejects.
 * @param {Function} fn - The function.
 * @returns {Promise<unknown>} The answer.
 */
export async function answer(fn) {
	try {
		return await fn();
	} catch {
		return "throws";
	}
}
