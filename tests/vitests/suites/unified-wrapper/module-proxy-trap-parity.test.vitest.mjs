/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-proxy-trap-parity.test.vitest.mjs
 *	@Date: 2026-12-22T15:00:17-08:00 (1797980417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:24:32-08:00 (1798032272)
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
 * member read, a read two members deep, a symbol read, the tag read, `in` and a descriptor ask, every reader — the host, a module,
 * the host, a module and the run's view in a full run and in a partial run, and `run.self` — runs exactly the plain
 * twin's traps, in its order, and answers exactly what it answers: the host's read of a member runs one `get` where
 * it ran a prototype ask first, a module's read runs one `get` where it described the member first and read it a
 * second time, a symbol read runs one `get` where the membership was asked by descriptor, `in` runs one `has`, and a
 * descriptor ask runs one `getOwnPropertyDescriptor` where the node and the redaction check each asked, and the
 * stand-in sealed its shadow with an extensibility ask of its own around every ask. The values are the plain twin's
 * in every reader and config.
 *
 * A descriptor ask through a view over the run and through `run.self`, and every listing, still run more than the plain
 * twin's traps; those cells are pinned as they are, each under #2104 (see `RUN_TRAPS`). Their values and refusals are
 * next's.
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
 * The cells that still run more than the plain twin's traps, and what they run (#2104). Every other cell is the plain
 * twin's. Two shapes remain, both next's own habit that the same issue removes: a view over the run and `run.self` ask a
 * member's descriptor a second time, and a listing describes each member again (with the permission manager running, the
 * redaction describes it once more; a module's or a full run's listing once more still). A cell with a single list holds
 * for every attribution; one with `off` and `permissions` holds `off` for the system off (the plain twin's when `off` is
 * left out) and `permissions` for precise and fast attribution.
 * @type {Record<string, string[] | {off?: string[], permissions: string[]}>}
 */
const RUN_TRAPS = {
	"viewFull:gopd": ["getOwnPropertyDescriptor:a", "getOwnPropertyDescriptor:a"],
	"runSelf:gopd": ["getOwnPropertyDescriptor:a", "getOwnPropertyDescriptor:a"],
	"host:keys": {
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
	"hostFull:keys": {
		permissions: [
			"ownKeys:",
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
	"viewFull:keys": {
		off: [
			"ownKeys:",
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a"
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
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a"
		]
	},
	"hostPartial:keys": {
		permissions: [
			"ownKeys:",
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
	"viewPartial:keys": {
		permissions: [
			"ownKeys:",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:box",
			"getOwnPropertyDescriptor:a"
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
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a"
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
			"getOwnPropertyDescriptor:a",
			"getOwnPropertyDescriptor:a"
		]
	},
	"viewFull:gopd_box": ["getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:box"],
	"runSelf:gopd_box": ["getOwnPropertyDescriptor:box", "getOwnPropertyDescriptor:box"]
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
	it.each(Object.keys(OPS))(
		"%s: every reader answers the plain twin's value, and runs its traps but for the cells under #2104",
		async (name) => {
			for (const reader of READER_NAMES) {
				const { value, traps } = await probe(config, reader, name);
				const runTraps = RUN_TRAPS[`${reader}:${name}`];
				const expected =
					runTraps === undefined
						? PLAIN[name].traps
						: Array.isArray(runTraps)
							? runTraps
							: config.attribution === "off"
								? (runTraps.off ?? PLAIN[name].traps)
								: runTraps.permissions;
				expect(traps, `${reader}: the traps the operation ran`).toStrictEqual(expected);
				expect(value, `${reader}: what the operation answered`).toBe(PLAIN[name].value);
			}
		}
	);
});
