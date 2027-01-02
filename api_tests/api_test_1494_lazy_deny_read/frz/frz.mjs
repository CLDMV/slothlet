/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/frz/frz.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:16-08:00 (1798824796)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder whose default export is a frozen object, so the folder holds it as data.
 * @module api_tests/api_test_1494_lazy_deny_read/frz/frz
 */

export default Object.freeze({ str: "FRZ-SECRET", box: { s: "FRZ-SECRET" } });
