/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_ambiguous/lib/h2.mjs
 *	@Date: 2026-12-06T17:50:50-08:00 (1796608250)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T18:01:27-08:00 (1796608887)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

const last = { value: undefined };
// Registered at the file's own top level, after an `await` opens the evaluation: the node's load is under way through
// the run's tree and the instance's own at once, so the live runtime's load walk cannot tell which one to pin to.
const bus = new EventEmitter();
// The await keeps this file's evaluation open while the write's two loads of the importing file get under way, so
// more than one load of the instance is pending when the listener registers.
await new Promise((resolve) => setTimeout(resolve, 20));
bus.on("tick", () => {
	try {
		last.value = self.probe.get();
	} catch (error) {
		last.value = `refused:${error?.code}:${error?.details?.caller ?? null}`;
	}
});

/**
 * Fire the helper's bus, running the listener it registered when it loaded.
 * @returns {void}
 */
export const fire = () => bus.emit("tick");

/**
 * What the listener read when it last ran.
 * @returns {string|undefined} The read, or the code of the error it hit.
 */
export const lastRead = () => last.value;
