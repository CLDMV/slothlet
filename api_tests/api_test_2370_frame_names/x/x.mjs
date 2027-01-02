/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2370_frame_names/x/x.mjs
 *	@Date: 2026-12-27T09:54:42-08:00 (1798394082)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:16-08:00 (1798824856)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two exports of one file that are each a callable Proxy of the module's. Each waits on a gate the
 * host holds before it reads `self.data.get`.
 * @module api_tests/api_test_2370_frame_names/x/x
 */
import { self } from "@cldmv/slothlet/runtime";

/** Waits on gate `a`, then calls the data leaf. */
export const a = new Proxy(async function implA() {
	await globalThis.slothletFrameGates.a.wait();
	return self.data.get();
}, {});

/** Waits on gate `b`, then calls the data leaf. */
export const b = new Proxy(async function implB() {
	await globalThis.slothletFrameGates.b.wait();
	return self.data.get();
}, {});
