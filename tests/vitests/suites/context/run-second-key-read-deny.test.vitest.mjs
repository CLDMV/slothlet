/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-second-key-read-deny.test.vitest.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.

/**
 * @fileoverview A node held at a second key is read by the read rules on the key as well as those on its own path: a member
 * either refuses is refused and left out of listings, descriptions and JSON, and a member that is not there reads as
 * undefined.
 *
 * Expected answers are those of the same calls made outside a run, on an instance of their own.
 *
 * Fixtures: `api_tests/api_test_run_second_key`.
 * @module tests/vitests/suites/context/run-second-key-read-deny
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_second_key/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];
const LEAVES = ["box", "fn", "inst", "arr"];
const CHANGES = ["reflect", "add", "define", "proto", "delete"];

// What `look` answers, in the order it answers it.
const ANSWERS = ["change", "keys", "in", "JSON", "spread", "descriptor", "first", "m", "d", "given", "absent"];

// Not asked here. A run lists the object below a key denied on its own in `Object.keys`, a spread and, for a function,
// `JSON.stringify`, lists an array's indices otherwise, and reads an element deleted through the node's path otherwise.
// `in` on a function denied on its own path answers at the key what it answers at that path.
const NOT_ASKED = [
	{ denied: "the key", leaf: "box", answers: ["keys", "spread"] },
	{ denied: "the key", leaf: "inst", answers: ["keys", "spread"] },
	{ denied: "the key", leaf: "fn", answers: ["keys", "spread", "JSON"] },
	{ denied: "the key", leaf: "arr", change: "delete", answers: ["first"] },
	{ denied: "the key and the node's own path", leaf: "arr", answers: ["keys", "spread"] },
	{ denied: "the key and the node's own path", leaf: "fn", answers: ["in"] }
];

// Where the key is stored and where it is read.
const WHERE = {
	"in a run": (api, store, read) => api.slothlet.context.run.self({}, async (v) => (store(v), await read(v))),
	"in a nested run": (api, store, read) =>
		api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, async (v) => (store(v), await read(v)))),
	"stored by the run above": (api, store, read) =>
		api.slothlet.context.run.self({}, async (v) => (store(v), await api.slothlet.context.run.self({}, read)))
};

describe.each(CONFIGS)("a node held at a second key under a read deny ($mode, $runtime)", (config) => {
	const booted = [];

	afterEach(async () => {
		for (const api of booted.splice(0)) await api.slothlet.shutdown();
	});

	const asked = (got, name, leaf, change) => {
		const skipped = NOT_ASKED.filter((row) => row.denied === name && row.leaf === leaf && (row.change ?? change) === change).flatMap(
			(row) => row.answers
		);
		return Object.fromEntries(ANSWERS.map((answer, index) => [answer, got[index]]).filter(([answer]) => !skipped.includes(answer)));
	};

	const boot = async (denied) => {
		const api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "reader.**", target: "**:write", effect: "allow" },
					...denied.map((target) => ({ caller: "reader.**", target, effect: "deny" }))
				]
			}
		});
		booted.push(api);
		for (const leaf of LEAVES) void api.data[leaf];
		await api.data.ready();
		return api;
	};

	describe.each([
		["the key", () => ["x.**:read"]],
		["the key and the node's own path", (leaf) => ["x.**:read", `data.${leaf}.**:read`]]
	])("denied on %s", (name, denied) => {
		describe.each(LEAVES)("%s", (leaf) => {
			describe.each(CHANGES)("after %s", (change) => {
				it.each(Object.keys(WHERE))("answers %s as outside a run", async (where) => {
					const outside = await boot(denied(leaf));
					outside.x = outside.data[leaf];
					const expected = await outside.reader.look(change, leaf);

					const api = await boot(denied(leaf));
					const got = await WHERE[where](
						api,
						(v) => void (v.x = v.data[leaf]),
						async (v) => await v.reader.look(change, leaf)
					);
					expect(asked(got, name, leaf, change)).toStrictEqual(asked(expected, name, leaf, change));
				});
			});
		});
	});
});
