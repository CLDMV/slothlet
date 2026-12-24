/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrant/api/author/c.mjs
 *	@Date: 2026-12-24T03:16:21-08:00 (1798110981)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T03:21:43-08:00 (1798111303)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function make() {
	return () => {
		const listener = async () => {
			try {
				(globalThis.__registrant ??= []).push(await self.vault.box.get());
			} catch (error) {
				(globalThis.__registrant ??= []).push(error?.code ?? String(error));
			}
		};
		globalThis.__registrantMade = listener;
		return self.bus.plain.on("evt", listener);
	};
}
