/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_mount/api/pm/pm.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:46-08:00 (1797740926)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy as the self-named default, whose `get` trap answers `o` as one of two objects: the one
 * a shared switch names (see lib/answer.mjs), which outlives a reload.
 * @module api_test_module_proxy_mount.api.pm.pm
 */
import { answer } from "../../lib/answer.mjs";

export default new Proxy(
	{ o: { deep: { x: "target" } } },
	{
		get(target, key, receiver) {
			if (key === "o") return answer();
			return Reflect.get(target, key, receiver);
		}
	}
);
