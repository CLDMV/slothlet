const vm = require("node:vm");
const tellIt = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error);
	}
};
exports.top = tellIt(() => vm.runInThisContext("1+1"));
exports.call = () => tellIt(() => vm.runInThisContext("1+1"));
