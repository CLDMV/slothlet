import { self } from "@cldmv/slothlet/runtime";

const attempt = (action) => {
	try {
		action();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/** Deletes a member of `data.obj`. */
export const del = (member) => attempt(() => {
	delete self.data.obj[member];
});

/** Replaces `data.obj` or `inst` wholesale. */
export const replace = (which, value) => attempt(() => {
	if (which === "obj") self.data.obj = value;
	else self.data.inst = value;
});

/** Writes or defines a member of `data.config`. */
export const writeConfig = (how) => attempt(() => {
	if (how === "assign") self.data.config.a = 2;
	else Object.defineProperty(self.data.config, "a", { value: 3, writable: true, enumerable: true, configurable: true });
});
