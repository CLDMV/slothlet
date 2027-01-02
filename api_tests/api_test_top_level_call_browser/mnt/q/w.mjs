/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_top_level_call_browser/mnt/q/w.mjs
 *	@Date: 2026-12-28T00:40:00-08:00 (1798447200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:40:00-08:00 (1798447200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The file's own top level calls through the host's api as it loads, and logs the answer or the refusal. */
try {
	globalThis.__slothletTopLevelBrowserLog.push(await globalThis.__slothletTopLevelBrowserHost.secret.get());
} catch (error) {
	const named = /caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null;
	globalThis.__slothletTopLevelBrowserLog.push(`${error?.code ?? String(error)}:${named}`);
}

/**
 * Whether the file loaded.
 * @returns {boolean} True.
 */
export function f() {
	return true;
}
