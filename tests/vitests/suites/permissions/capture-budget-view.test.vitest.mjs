/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/capture-budget-view.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T00:00:00-08:00 (1796716800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A capture read at a smaller budget is the capture a fresh one at it holds (#768).
 *
 * @description
 * `runtime_captureBudget` reads a structured capture again at a smaller budget: the walk's first stage
 * reads the one capture the walk took at its deeper budget. The budget counts every site the engine
 * walked, so the view holds exactly the sites — with exactly the `truncated` flag and the trailing
 * gap — a capture taken fresh at that budget holds. On the text path there is no such view (the text
 * drops a builtin's and an unparseable line, and an engine without the call-site hook may ignore the
 * stack limit), so those reads capture their own; this file is Node-only because only the structured
 * path has the view.
 *
 * The view and the fresh capture are taken at different statements of the one frame that makes them,
 * so that frame's own position differs between the two — everything below it is the same stack, and
 * that is what the walk reads on. The digest is therefore cut below the first frame of this file (the
 * frame that made both captures) before the two are compared.
 *
 * @module tests/vitests/suites/permissions/capture-budget-view
 */

import { describe, it, expect } from "vitest";
import { runtime_captureFrames, runtime_captureBudget } from "#handlers/frame-placement";

/**
 * Wrap `fn` in `depth` nested frames, so the capture's stack is that much deeper.
 * @param {number} depth - Frames to nest.
 * @param {Function} fn - What to run at the bottom.
 * @returns {*} What `fn` returned.
 */
const pad = (depth, fn) => (depth > 0 ? pad(depth - 1, fn) : fn());

/**
 * What a capture holds, as comparable values: its frames' fields, and its truncated flag and trailing
 * gap.
 * @param {Iterable<object> & {truncated: boolean, trailingGap: boolean}} capture - The capture.
 * @returns {{frames: object[], truncated: boolean, trailingGap: boolean}} The values.
 */
const digest = (capture) => {
	const frames = [];
	for (const frame of capture) frames.push({ ...frame });
	return { frames, truncated: capture.truncated, trailingGap: capture.trailingGap };
};

/**
 * The digest cut below the frame that made the captures: the first frame of this file is dropped with
 * everything above it (the capture's own frames and that frame's position, which differs between the
 * two captures by where in it each capture was made). The frames below it — the pad's and the
 * runner's — are what a reader of the walk decides on.
 * @param {{frames: object[], truncated: boolean, trailingGap: boolean}} ofDigest - The digest.
 * @returns {{frames: object[], truncated: boolean, trailingGap: boolean}} The cut digest.
 */
const belowCaller = (ofDigest) => {
	const at = ofDigest.frames.findIndex((frame) => String(frame.path).endsWith("capture-budget-view.test.vitest.mjs"));
	expect(at).toBeGreaterThanOrEqual(0);
	return { frames: ofDigest.frames.slice(at + 1), truncated: ofDigest.truncated, trailingGap: ofDigest.trailingGap };
};

describe("capture budget view (#768) > a capture read again at a budget", () => {
	it("holds the sites a fresh capture at that budget holds, when the budget cuts the stack", () => {
		// Deep enough that both budgets cut the stack, so the view's truncated flag has to be the fresh
		// capture's, not merely its frames.
		const { full, view, fresh } = pad(60, () => {
			const full = runtime_captureFrames(50);
			return { full, view: runtime_captureBudget(full, 25), fresh: runtime_captureFrames(25) };
		});
		expect(full.structured).toBe(true);
		expect(full.truncated).toBe(true);
		expect(view.structured).toBe(true);
		expect(view.truncated).toBe(true);
		expect(belowCaller(digest(view))).toEqual(belowCaller(digest(fresh)));
	});

	it("holds the sites a fresh capture at that budget holds, when neither budget cuts the stack", () => {
		const { full, view, fresh } = pad(4, () => {
			const full = runtime_captureFrames(50);
			return { full, view: runtime_captureBudget(full, 25), fresh: runtime_captureFrames(25) };
		});
		expect(full.structured).toBe(true);
		expect(view.structured).toBe(true);
		expect(view.truncated).toBe(fresh.truncated);
		expect(belowCaller(digest(view))).toEqual(belowCaller(digest(fresh)));
	});
});
