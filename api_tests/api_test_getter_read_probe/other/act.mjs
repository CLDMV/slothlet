import { self } from "@cldmv/slothlet/runtime";

const attempt = (action) => {
	try {
		return action();
	} catch (error) {
		return "ERR " + (error?.code ?? error?.name ?? "threw");
	}
};

export const probe = (member) => ({
	read: attempt(() => (self.data.obj[member], "ok")),
	in: attempt(() => (member in self.data.obj)),
	keys: attempt(() => Object.keys(self.data.obj).includes(member)),
	spread: attempt(() => member in { ...self.data.obj }),
	descriptor: attempt(() => {
		const d = Object.getOwnPropertyDescriptor(self.data.obj, member);
		return d === undefined ? "undefined" : "value" in d ? "data" : "accessor";
	})
});
