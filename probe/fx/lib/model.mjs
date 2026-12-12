// Shared by the fixture's module and by the plain-JS twin.
export const SYM = Symbol.for("rv.sym");
export function makeObj() {
	const proto = {
		px: 1,
		get pgx() { return this.x; },
		set psx(v) { this.x = v; },
		pinc() { this.x += 1; return this.x; }
	};
	const obj = Object.create(proto);
	Object.assign(obj, { x: 7, list: [1, 2], deep: { x: 3, get gx() { return this.x; }, set sx(v) { this.x = v; } } });
	Object.defineProperty(obj, "gx", { get() { return this.x; }, enumerable: true, configurable: true });
	Object.defineProperty(obj, "sx", { set(v) { this.x = v; }, enumerable: true, configurable: true });
	obj.inc = function () { this.x += 1; return this.x; };
	obj[SYM] = "s";
	return obj;
}
