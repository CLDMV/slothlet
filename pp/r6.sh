# The run and class test files on the prototype, one by one from file number $1; stops by itself after 20 minutes.
npm ci --ignore-scripts > /tmp/ci.log 2>&1 || tail -20 /tmp/ci.log
clean() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }; n=$(node -p 'require("./pp/files.json").length' 2>/dev/null || node --input-type=commonjs -p 'JSON.parse(require("fs").readFileSync("pp/files.json")).length'); i=$1
while [ $i -lt $n ] && [ $SECONDS -lt 1200 ]; do node --input-type=commonjs -e 'const fs=require("fs");fs.writeFileSync("pp/one.json",JSON.stringify([JSON.parse(fs.readFileSync("pp/files.json"))[process.argv[1]]]))' $i; s=$SECONDS
VITEST_HEAP_MB=2560 timeout 540 npm run vitest -- --workers 1 --test-list pp/one.json > /tmp/t.log 2>&1; x=$?; echo "FILE $i exit $x $((SECONDS - s))s $(cat pp/one.json)"; [ $x = 0 ] && [ "$(clean /tmp/t.log | grep -a -c 'FAILED (')" = 0 ] || { clean /tmp/t.log | grep -a '^ FAIL ' | sort -u | head -40 | cut -c1-300; clean /tmp/t.log | grep -a '^AssertionError\|^TypeError\|^SlothletError\|❯ tests' | sort | uniq -c | sort -rn | head -25 | cut -c1-260; }; i=$((i + 1)); done
echo "NEXT $i of $n"
