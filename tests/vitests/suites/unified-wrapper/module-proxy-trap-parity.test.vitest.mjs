/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-proxy-trap-parity.test.vitest.mjs
 *	@Date: 2026-12-22T15:00:17-08:00 (1797980417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:11:42-08:00 (1797984702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node that fronts a module's own Proxy runs the traps plain JavaScript runs (#2093).
 *
 * @description
 * Fixture `api_test_2093_proxy_member_reads`: `api/rpx.mjs` default-exports a recording Proxy over a plain target,
 * and `api/reader.mjs` runs an operation on it. The plain twin is the same target and handler, never mounted. For a
 * member read, a read two members deep, a symbol read, `in` and a descriptor ask, every reader — the host, a module,
 * the host, a module and the run's view in a full run and in a partial run, and `run.self` — runs exactly the plain
 * twin's traps, in its order, and answers exactly what it answers: the host's read of a member runs one `get` where
 * it ran a prototype ask first, a module's read runs one `get` where it described the member first and read it a
 * second time, a symbol read runs one `get` where the membership was asked by descriptor, `in` runs one `has`, and a
 * descriptor ask runs one `getOwnPropertyDescriptor` where the node and the redaction check each asked, and the
 * stand-in sealed its shadow with an extensibility ask of its own around every ask. The values are the plain twin's
 * in every reader and config.
 *
 * Two places a run answers through the rules instead of plain JS, and pin what the rules run there (next answers the
 * same values and refusals): a full run's view answers a descriptor ask through the read the rules run, whose `get`
 * follows the descriptor — next asks the descriptor and the prototype around its read again, so the count here is the
 * gate's minimal form, and a view over the run and `run.self` ask the descriptor once more before it. A listing's
 * cells hold one sequence per attribution: with the permission manager running, the redaction describes each member
 * once more (next describes once more still).
 *
 * @module tests/vitests/suites/unified-wrapper/module-proxy-trap-parity
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { REC, makeRec, target } from "../../../../api_tests/api_test_2093_proxy_member_reads/rec.mjs";
import { OPS } from "../../../../api_tests/api_test_2093_proxy_member_reads/ops.mjs";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2093_proxy_member_reads");

/** The configs the rows run under: eager/lazy, async/live, and precise/fast attribution, plus permissions off. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast", "off"].map((attribution) => ({ mode, runtime, attribution })))
);

/** The plain twin: the same target and handler, never mounted, one fresh Proxy per operation. */
const PLAIN = {};
for (const name of Object.keys(OPS)) {
	REC.on = false;
	const twin = makeRec(target());
	REC.log.length = 0;
	REC.phase = "op";
	REC.on = true;
	let value;
	try {
		value = OPS[name](twin);
	} catch (error) {
		value = `throw: ${error?.code ?? String(error)}`;
	}
	REC.on = false;
	PLAIN[name] = { value, traps: REC.log.splice(0).map((asked) => `${asked.trap}:${asked.key}`) };
}

/** The readers a row runs the operation for, in the order the design lists them. */
const READERS = {
	host: async (api, name) => {
		REC.phase = "acquire";
		REC.on = true;
		const n = api.rpx;
		REC.phase = "op";
		try {
			return await OPS[name](n);
		} finally {
			REC.on = false;
		}
	},
	module: (api, name) => api.reader.op(name),
	hostFull: (api, name) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => READERS.host(api, name) }),
	moduleFull: (api, name) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.reader.op(name) }),
	viewFull: (api, name) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (v) => READERS.host(v, name) }),
	hostPartial: (api, name) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => READERS.host(api, name) }),
	modulePartial: (api, name) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.reader.op(name) }),
	viewPartial: (api, name) =>
		api.slothlet.context.scope({ context: {}, isolation: "partial", self: true, fn: (v) => READERS.host(v, name) }),
	runSelf: (api, name) => api.slothlet.context.run.self({}, (v) => READERS.host(v, name))
};
const READER_NAMES = Object.keys(READERS);

/**
 * The cells a run answers through the rules instead of plain JS (#2093), pinned to what the rules run there. A full
 * run's view answers a descriptor ask through the read the rules run, whose `get` follows the descriptor, and a
 * listing runs that read per member; next asks the descriptor and the prototype around its read again, so these are
 * the gate's minimal form — the values and the refusals are next's. A view over the run and `run.self` ask the
 * descriptor once more before it, and a partial run's view takes the reader's own path (the plain twin's), so it is
 * not listed here. A listing's cells hold one sequence per attribution: with the permission manager running, the
 * redaction describes each member once more (next describes once more still), so `off` and `permissions` differ.
 * @type {Record<string, string[] | {off: string[], permissions: string[]}>}
 */
const RUN_TRAPS = {
	"moduleFull:gopd": ["getOwnPropertyDescriptor:a", "get:a"],
	"moduleFull:gopd_box": ["getOwnPropertyDescriptor:box", "get:box"],
	"viewFull:gopd": ["getOwnPropertyDescriptor:a", "getOwnPropertyDescriptor:a", "get:a"],
	"viewFull:gopd_box": ["getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:box", "get:box"],
	"runSelf:gopd": ["getOwnPropertyDescriptor:a", "getOwnPropertyDescriptor:a", "get:a"],
	"runSelf:gopd_box": ["getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:box", "get:box"],
	"host:keys": {
		off: ["ownKeys:", "getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:a"],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"hostFull:keys": {
		off: ["ownKeys:", "getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:a"],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"hostPartial:keys": {
		off: ["ownKeys:", "getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:a"],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"viewPartial:keys": {
		off: ["ownKeys:", "getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:a"],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"module:keys": {
		off: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"modulePartial:keys": {
		off: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
		]
	},
	"moduleFull:keys": {
		off: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"get:a"
		],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"get:a"
		]
	},
	"viewFull:keys": {
		off: [
			"ownKeys:",
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a",
			"get:a"
		],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a",
			"get:a"
		]
	},
	"runSelf:keys": {
		off: [
			"ownKeys:",
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a",
			"get:a"
		],
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:box",
			"get:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a",
			"get:a"
		]
	}
};

/**
 * Run one operation for one reader on a fresh instance, and report the traps the operation ran and what it answered.
 * The recorder's `acquire` phase keeps the reader's own acquisition of the Proxy out of the row's trap list.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config the row runs under.
 * @param {string} reader - Which reader runs it.
 * @param {string} name - The operation.
 * @returns {Promise<{value: *, traps: string[]}>} What the operation answered and the traps it ran, in order.
 */
async function probe(config, reader, name) {
	const instance = await slothlet({
		base: path.join(FIXTURE, "api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(config.attribution === "off" ? {} : { permissions: { policy: "allow", caller: { attribution: config.attribution } } })
	});
	try {
		await instance.reader;
		REC.log.length = 0;
		REC.phase = "op";
		const value = await READERS[reader](instance, name);
		const traps = REC.log
			.splice(0)
			.filter((asked) => asked.phase === "op")
			.map((asked) => `${asked.trap}:${asked.key}`);
		return { value, traps };
	} finally {
		await instance.slothlet.shutdown();
	}
}

describe.each(CONFIGS)("a module's own Proxy runs the traps plain JS runs ($mode, $runtime, $attribution)", (config) => {
	it.each(Object.keys(OPS))("%s: every reader runs the plain twin's traps and answers its value", async (name) => {
		for (const reader of READER_NAMES) {
			const { value, traps } = await probe(config, reader, name);
			const runTraps = RUN_TRAPS[`${reader}:${name}`];
			const expected =
				runTraps === undefined
					? PLAIN[name].traps
					: Array.isArray(runTraps)
						? runTraps
						: config.attribution === "off"
							? runTraps.off
							: runTraps.permissions;
			expect(traps, `${reader}: the traps the operation ran`).toStrictEqual(expected);
			expect(value, `${reader}: what the operation answered`).toBe(PLAIN[name].value);
		}
	});
});
