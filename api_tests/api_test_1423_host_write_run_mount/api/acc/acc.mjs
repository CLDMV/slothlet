/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1423_host_write_run_mount/api/acc/acc.mjs
 *	@Date: 2027-01-01T21:39:56-08:00 (1798868396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T21:48:23-08:00 (1798868903)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1423 fix round): a module whose member is a setter, so one host write has an observable
 * application count — the module's own state records every run of the setter.
 * @module api_test_1423_host_write_run_mount.acc
 */

const log = [];

export default {
	get log() {
		return log.slice();
	},
	set entry(v) {
		log.push(v);
	}
};
