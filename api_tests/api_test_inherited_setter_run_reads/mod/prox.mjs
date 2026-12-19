/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/prox.mjs
 *	@Date: 2026-12-14T03:42:46-08:00 (1797248566)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:13-08:00 (1797258253)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain instance whose prototype a test replaces with a Proxy over an object holding the accessor: a
 * trap-less Proxy forwards a write to the setter with the receiver kept, as plain JavaScript reads it. The accessor
 * lives in the fixture's lib, which the writer module imports.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/prox
 */

class ProxHolder {
	pstore = 1;
}

export default new ProxHolder();
