/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/pxy/pxy.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T02:26:05-08:00 (1797589565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that exports its own Proxy as its default, so the node is the module's proxy. The Proxy
 * logs every `get` and `getOwnPropertyDescriptor` trap it runs — including which member each was for — so a read of
 * the module can be shown to run none of its traps, and the log itself is one of the Proxy's members.
 * @module api_tests/api_test_1494_lazy_deny_read/pxy/pxy
 */

/** Every `get` and `getOwnPropertyDescriptor` trap the Proxy has run, oldest first. */
const log = [];

const target = { log, str: "PX-SECRET", box: { s: "PX-SECRET" } };

export default new Proxy(target, {
	get(targetMember, prop, receiver) {
		log.push(`get:${String(prop)}`);
		return Reflect.get(targetMember, prop, receiver);
	},
	getOwnPropertyDescriptor(targetMember, prop) {
		log.push(`gopd:${String(prop)}`);
		return Reflect.getOwnPropertyDescriptor(targetMember, prop);
	}
});
