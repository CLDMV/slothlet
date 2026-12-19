/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runner/test-conditional-shard.test.vitest.mjs
 *	@Date: 2026-12-14T17:22:38-08:00 (1797297758)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T17:34:28-08:00 (1797298468)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The shard flags CI appends to `npm test` reach the Vitest runner untouched.
 * @module tests/vitests/suites/runner/test-conditional-shard.test.vitest
 */

import { describe, it, expect } from "vitest";
import { parseShardArgs, planRun } from "../../../test-conditional.mjs";
import { parseArguments } from "../../run-all-vitest.mjs";

describe("test sharding flags", () => {
	it("forwards --shard=k/n and --blobs-dir=<dir> and reports the shard number", () => {
		expect(parseShardArgs(["--shard=2/4", "--blobs-dir=shard-blobs"])).toEqual({
			forwarded: ["--shard=2/4", "--blobs-dir=shard-blobs"],
			index: 2
		});
	});

	it("is not sharded without the flags", () => {
		expect(parseShardArgs([])).toEqual({ forwarded: [], index: null });
	});

	it("rejects a malformed value instead of passing it to a shell", () => {
		expect(() => parseShardArgs(["--shard=1/4;rm"])).toThrow(TypeError);
		expect(() => parseShardArgs(["--blobs-dir=a b"])).toThrow(TypeError);
	});

	it("leaves the flags with the runner, not as test patterns", () => {
		const parsed = parseArguments(["--shard=1/4", "--blobs-dir=shard-blobs"]);
		expect(parsed.vitestArgs).toEqual(["--shard=1/4", "--blobs-dir=shard-blobs"]);
		expect(parsed.testPatterns).toEqual([]);
	});

	it("rejects a bare --shard or --blobs-dir and asks for the = form", () => {
		expect(() => parseShardArgs(["--shard", "1/4"])).toThrow(/= form/);
		expect(() => parseShardArgs(["--blobs-dir", "shard-blobs"])).toThrow(/= form/);
	});
});

describe("planRun", () => {
	it("runs the plain vitest command and the unsplit work with no flags", () => {
		expect(planRun([])).toEqual({ vitestCommand: "npm run vitest", runsUnsplit: true });
	});

	it("forwards shard 1 and runs the unsplit work with it", () => {
		expect(planRun(["--shard=1/4", "--blobs-dir=shard-blobs"])).toEqual({
			vitestCommand: "npm run vitest -- --shard=1/4 --blobs-dir=shard-blobs",
			runsUnsplit: true
		});
	});

	it("forwards shard 3 and leaves the unsplit work to shard 1", () => {
		expect(planRun(["--shard=3/4", "--blobs-dir=shard-blobs"])).toEqual({
			vitestCommand: "npm run vitest -- --shard=3/4 --blobs-dir=shard-blobs",
			runsUnsplit: false
		});
	});
});
