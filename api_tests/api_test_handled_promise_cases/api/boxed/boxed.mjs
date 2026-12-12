/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/api/boxed/boxed.mjs
 *	@Date: 2026-11-30T21:48:57-08:00 (1796104137)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:05-08:00 (1796106725)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A file exporting an object whose `default` is the function its node calls (#1118).
 * @module api_test_handled_promise_cases/boxed/boxed
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	/**
	 * The context the call runs in, the leaf it runs as, who called it, or a rejected promise the file handled.
	 * @param {string} [what="context"] - "context" for the context, "self" for the leaf's path, "caller" for the caller's
	 *   path, "handled" for the promise.
	 * @returns {*} The context, a path, or the promise.
	 */
	default(what = "context") {
		if (what === "context") return self.slothlet.context.get();
		if (what === "self") return self.slothlet.metadata.self()?.path?.join(".") ?? null;
		if (what === "caller") return self.slothlet.metadata.caller()?.path?.join(".") ?? null;
		const p = Promise.reject(new Error("boxed handled"));
		p.catch(() => {});
		return p;
	}
};
