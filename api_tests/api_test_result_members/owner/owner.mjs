const both = [{ v: "a" }, { v: "b" }];
class Inner {
	list = both;
	deep = [[{ v: "d" }]];
}
class Holder {
	pub = 1;
	items = [{ v: "a" }, { v: "b" }];
	grid = [[1, { v: "g" }], [2]];
	inner = new Inner();
	map = new Map([["m", [{ v: "m" }]]]);
	set = new Set([[{ v: "s" }]]);
}
export const instance = new Holder();
class Two {
	list = both;
	inner = { list: both };
}
export const two = new Two();
export const plain = { list: [{ v: "a" }, { v: "b" }], o: { grid: [[{ v: "g" }]] }, m: new Map([["m", [{ v: "m" }]]]), s: new Set([[1]]) };
export const array = [{ v: "a" }, [2, [{ v: "n" }]], new Inner()];
export const url = { u: new URL("http://example.com/x"), pub: 1 };
export const held = { a: 1, hidden: "H", list: ["a", "S"], o: { x: 1 } };
export const result = { toJSON: () => held };
export const tail = { toJSON: () => ({ list: ["a", "S"] }) };
export const getter = {
	pub: 1,
	get g() {
		return "G";
	}
};
export const proxied = { a: 1, p: new Proxy({ b: 2 }, {}) };
