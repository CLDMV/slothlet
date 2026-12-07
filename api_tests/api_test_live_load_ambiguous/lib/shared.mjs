/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_ambiguous/lib/h.mjs
 *	@Date: 2026-12-06T17:08:01-08:00 (1796605681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T17:25:45-08:00 (1796606745)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

const last = { value: undefined };
// Registered at the file's own top level, after a `await` gives the other api files' loads their turn: with the
// loads of every api file importing this helper pending at once, the live runtime's load walk cannot tell which
// one to pin to.
const bus = new EventEmitter();
// The await keeps this file's evaluation open while the other api files' loads get under way, so more than one
// load of the instance is pending when the listener registers.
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
