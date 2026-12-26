/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/framework-hashes.browser.mjs
 *	@Date: 2026-12-21T11:17:28-08:00 (1797880648)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T06:39:50-08:00 (1797950390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `#helpers/framework-hashes` under the `browser` condition, and wherever the `node` condition does not
 * apply: an empty list, as a page has no script hashes to compare with (#1756). The empty list is handed to the host
 * the condition's files share (#2020).
 * @module @cldmv/slothlet/helpers/framework-hashes.browser
 * @internal
 */

import { checkFrameworkScript, checkHostFrameworkScript, frameworkHashCopies, useFrameworkHashes } from "./framework-hashes-host.mjs";

export * from "./framework-hashes-host.mjs";

useFrameworkHashes(new (frameworkHashCopies().Map)());

// The files of the split run the check of their own loads once the list is supplied (#1756): this file's own and
// the host file's, whose body ran before this one supplied and whose check would have said nothing there. In a
// page the list is empty and the checks say nothing; under Node, where the build's component walk imports this
// file by its path, both files are listed and their checks run against it.
checkFrameworkScript();
checkHostFrameworkScript();
