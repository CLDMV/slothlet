/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrant/lib/h.mjs
 *	@Date: 2026-12-24T03:16:21-08:00 (1798110981)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T03:21:44-08:00 (1798111304)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export function makeListener(self, out) {
	return async function helperListener() {
		try {
			out.push(await self.vault.box.get());
		} catch (error) {
			out.push(error?.code ?? String(error));
		}
	};
}

export function registerOn(node, listener) {
	return node.on("evt", listener);
}
