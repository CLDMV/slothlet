class Holder {
	x = 1;
	get sx() {
		return 1;
	}
	set sx(value) {
		this._v = value;
	}
}
export default new Holder();
