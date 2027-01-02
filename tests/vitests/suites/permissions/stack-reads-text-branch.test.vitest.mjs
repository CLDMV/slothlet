/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/stack-reads-text-branch.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:47-08:00 (1798825607)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The walk's capture shape where the engine's stacks are text (#1223).
 *
 * @description
 * On an engine whose stacks are text the walk's stages capture their own: the first stage reads one
 * capture of its own budget, and only a trace that settled nothing is read again, further out, from a
 * capture of its own. The engine here is Node, whose stacks are structured; the formatter-hook check is
 * stubbed to false so the capture takes the text branch, and the read's count pins the decision — a
 * read the first stage settles costs one capture, where the branch's earlier shape took the deeper
 * base the structured path shares plus a fresh capture at the smaller budget.
 *
 * Fixture: `api_tests/api_test_stack_read_once` (`math`, `waiter`).
 *
 * @module tests/vitests/suites/permissions/stack-reads-text-branch
 */
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import slothlet from "@cldmv/slothlet";
import { stackReadCount } from "#helpers/stack-read";
import { makeReadsPerCall } from "../../setup/flow.mjs";

// The capture takes its text branch off the formatter-hook check, once per capture; Node's stacks are
// structured, so the check is stubbed to false to hold the branch to the shape a text engine takes. The
// rest of the module is kept as it is — the stub changes which branch the capture takes, nothing else.
vi.mock("#helpers/stack-read", async (importOriginal) => {
	const actual = await importOriginal();
	return { ...actual, hasFormatterHook: () => false };
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_stack_read_once");

const readsPerCall = makeReadsPerCall(stackReadCount);

describe("the text branch's captures per walk (#1223)", () => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("a read the first stage settles costs one capture, not the deeper base plus a fresh one", async () => {
		api = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "live",
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "fast" } }
		});
		const pending = api.waiter.wait();
		// The walk's first stage captures its own at the stage's budget, where the earlier shape read the deeper
		// base plus a fresh capture at the smaller budget. The count is the whole access's reads: the reads the
		// access itself makes, the walk's answer that names no caller re-read to the stack's end before the host
		// is concluded (#690), and the walk's captures — one here, where the earlier shape took two.
		const reads = readsPerCall(api, 0);
		api.waiter.release();
		await pending;
		expect(reads).toBe(5);
	});
});
