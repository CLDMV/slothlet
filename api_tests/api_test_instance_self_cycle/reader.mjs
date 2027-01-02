/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_self_cycle/reader.mjs
 *	@Date: 2026-12-12T02:59:46-08:00 (1797073186)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:38-08:00 (1798824998)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export async function reader(value) {
	const attempt = (change) => {
		try {
			return { value: change() };
		} catch (error) {
			return { error: error?.code ?? String(error?.name ?? error) };
		}
	};
	return {
		direct: attempt(() => value.s),
		through: attempt(() => value.parent.s),
		deep: attempt(() => value.parent.parent.s),
		call: attempt(() => value.parent.mark())
	};
}
