npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
node pp/p-this.mjs before=pp/base > /tmp/this.txt 2>&1; python3 pp/wrong.py /tmp/this.txt | head -400; echo "=== END"
