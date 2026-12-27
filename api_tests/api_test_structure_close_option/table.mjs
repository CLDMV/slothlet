/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/table.mjs
 *	@Date: 2026-12-12T13:18:43-08:00 (1797110323)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:09:50-08:00 (1797116990)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A broad table of closings of api nodes, by every route a closing can take. It has no expectations of its own: the
 * parity test runs it with `api.mutations.freeze: true` and compares the answers with the ones recorded on `origin/next`
 * (`next-answers.json`, made by running this same file on that branch with `record.mjs`).
 * @module api_test_structure_close_option.table
 */

import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** What is closed: a label, the api path, and whether a route that is not the host's may reach it. */
export const TARGETS = [
	["root", "", true],
	["folder", "ns", true],
	["nested folder", "ns.sub", false],
	["file with several exports", "pair", true],
	["file with a default function and a named export", "mixed", true],
	["callable folder", "callable", true],
	["folder holding only a function", "solo", false],
	["class that is a file's only export", "account", false],
	["data", "cfg", true],
	["folder from an index file", "math", false],
	["function of a folder", "math.add", false]
];

/** How it is closed. */
export const CLOSINGS = [
	["freeze", (node) => Object.freeze(node)],
	["seal", (node) => Object.seal(node)],
	["preventExtensions", (node) => Object.preventExtensions(node)],
	["Reflect.preventExtensions", (node) => Reflect.preventExtensions(node)],
	["define non-configurable", (node) => Object.defineProperty(node, "fixedA", { value: 1, configurable: false })],
	["define a new member, `configurable` left out", (node) => Object.defineProperty(node, "fixedB", { value: 1 })]
];

/** How it is reached. `host`: from the host, as it was before anything loaded and after `await`. */
export const ROUTES = ["host unloaded", "host loaded", "self", "full run", "partial run", "kept self", "kept run view"];

/**
 * The node at a dotted path (the empty path is the root).
 * @param {object} root - The api or a view.
 * @param {string} path - The path.
 * @returns {object} The node.
 */
const at = (root, path) => (path === "" ? root : path.split(".").reduce((node, key) => node[key], root));

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answerOf = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

/**
 * How closed a node reads, and what a later write to it does.
 * @param {object} api - The api.
 * @param {string} path - The node.
 * @returns {object} The state.
 */
function stateOf(api, path) {
	const node = at(api, path);
	const write = answerOf(() => {
		node.zz = 1;
	});
	const had = "zz" in node;
	if (had) delete node.zz;
	return {
		frozen: Object.isFrozen(node),
		sealed: Object.isSealed(node),
		extensible: Object.isExtensible(node),
		write: had ? "kept" : write,
		fixed: Object.getOwnPropertyDescriptor(node, "fixedA")?.configurable ?? null,
		left: Object.getOwnPropertyDescriptor(node, "fixedB")?.configurable ?? null
	};
}

/**
 * Run one closing by one route.
 * @param {Function} slothlet - The factory.
 * @param {object} options - Instance options.
 * @param {string} route - How it is reached.
 * @param {string} path - The node.
 * @param {Array} closing - The closing.
 * @returns {Promise<object>} What it answered and how the node reads afterwards.
 */
async function one(slothlet, options, route, path, closing) {
	const [name, close] = closing;
	const api = await slothlet(options);
	try {
		let answer;
		if (route === "host unloaded") answer = answerOf(() => close(at(api, path)));
		else if (route === "host loaded") {
			if (path !== "") await at(api, path);
			answer = answerOf(() => close(at(api, path)));
		} else if (route === "self") {
			const kind = { freeze: "freeze", seal: "seal", preventExtensions: "preventExtensions", "Reflect.preventExtensions": "reflect" }[name];
			answer =
				kind === undefined
					? await api.leaves.closer.define(
							path,
							name.startsWith("define a new") ? "fixedB" : "fixedA",
							name.startsWith("define a new") ? { value: 1 } : { value: 1, configurable: false }
						)
					: await api.leaves.closer.close(path, kind);
		} else if (route === "full run" || route === "partial run") {
			answer = await api.slothlet.context.scope({
				context: {},
				isolation: route === "full run" ? "full" : "partial",
				self: true,
				fn: async (view) => answerOf(() => close(at(view, path)))
			});
		} else if (route === "kept self") {
			const kind = { freeze: "freeze", seal: "seal", preventExtensions: "preventExtensions" }[name];
			if (kind === undefined) answer = "n/a";
			else {
				await api.leaves.closer.keep(path);
				answer = await api.leaves.closer.closeKept(kind);
			}
		} else {
			const view = await api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: async (self) => ({ self }) });
			answer = answerOf(() => close(at(view.self, path)));
		}
		return { answer, after: stateOf(api, path), still: await api.math.add(1, 2) };
	} catch (error) {
		return { threw: error.code ?? `${error.constructor.name}: ${error.message}` };
	} finally {
		await api.slothlet.shutdown();
	}
}

/**
 * The whole table for one mode and runtime. Every row gets a copy of the fixture of its own, since closing a node of a file
 * closes the module's own object, which a second build of the same file shares.
 * @param {Function} slothlet - The factory.
 * @param {object} config - `{ mode, runtime, extra }`: the mode, the runtime, and instance options added to every row.
 * @returns {Promise<object>} The answers by `route | target | closing`.
 */
export async function runTable(slothlet, { mode, runtime, extra = {} }) {
	mkdirSync("tmp", { recursive: true });
	const work = mkdtempSync(resolve("tmp", "structure-close-table-"));
	const answers = {};
	try {
		let count = 0;
		for (const route of ROUTES) {
			for (const [label, path, anyRoute] of TARGETS) {
				if (!anyRoute && !route.startsWith("host")) continue;
				for (const closing of CLOSINGS) {
					const base = resolve(work, `row-${count++}`);
					cpSync(resolve(HERE, "api"), base, { recursive: true });
					answers[`${route} | ${label} | ${closing[0]}`] = await one(
						slothlet,
						{ base, mode, runtime, silent: true, ...extra },
						route,
						path,
						closing
					);
				}
			}
		}
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
	return answers;
}
