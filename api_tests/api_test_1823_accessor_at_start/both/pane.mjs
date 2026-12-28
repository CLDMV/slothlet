/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/both/pane.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T21:40:13-08:00 (1798436413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file's side of a node both sides of a merge hold an accessor `me` on.
 */
import { make } from "../lib/make.mjs";

const obj = make("file");

/**
 * A call into the file.
 * @returns {number} One.
 */
obj.fileOnly = () => 1;

export default obj;
