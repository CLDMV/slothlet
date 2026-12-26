/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1509_caller_places/m/m.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T04:42:17-08:00 (1797597737)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Fixture for #1509: a chain of calls through the leaves of one file, reaching the target through `self`, run in
 * several places (outside a run, in `run()`, in a partial and a full-isolation scope, in a nested run). The
 * file-private `hop` is one of the chain's hops, as the issue describes.
 * @module api_test_1509_caller_places.m
 */

/** A file-private hop the chain passes through (not a leaf of its own). */
const hop = () => self.m.l3();

/** Chain leaf 1: calls leaf 2 directly. */
export const l1 = async () => self.m.l2();
/** Chain leaf 2: reaches leaf 3 through the file-private hop. */
export const l2 = async () => hop();
/** Chain leaf 3. */
export const l3 = async () => self.m.l4();
/** Chain leaf 4. */
export const l4 = async () => self.m.l5();
/** Chain leaf 5: reaches the target through `self` at call time. */
export const l5 = async () => self.t.get();
/** Reaches the target through `self` in one hop (no chain). */
export const direct = async () => self.t.get();
/** Opens a run of its own and reaches the target inside it. */
export const runInside = async () => self.slothlet.context.run({}, () => self.t.get());
/** Hands the rest of the chain into a run it opens. */
export const chainRun = async () => self.slothlet.context.run({}, () => self.m.l2());
/** Writes a namespace and passes its view as caller code down the chain. Under full isolation only the caller's run holds it (the synthetic run-written case, pinned in the full and nested places); under partial isolation the write through `self` reaches the instance by design (CONTEXT-PROPAGATION.md). */
export const chainNs = async () => {
	self.extra = { hold: 1 };
	return self.m.l2(self.extra);
};
/** Writes a namespace that holds a callback and hands that callback to `g`, which calls it back inside its own call. */
export const nsObjCb = async () => {
	self.xa = { cb: () => self.t.get() };
	return self.g.run(self.xa.cb);
};
/** Opens a run of its own, writes a namespace that holds a callback inside it, and hands that callback to `g` inside the run. */
export const inRunNs = async () =>
	self.slothlet.context.run({}, () => {
		self.xr = { cb: () => self.t.get() };
		return self.g.run(self.xr.cb);
	});
