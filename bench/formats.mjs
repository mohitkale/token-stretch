// Synthetic outputs written in the layout of common tools, plus failures to
// plant in them. Everything here is made up. Seeded, so every run is the same.
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const AREAS = ['cart', 'orders', 'users', 'search', 'invoices', 'reports', 'sessions', 'uploads', 'settings', 'webhooks'];
const VERBS = ['returns the total', 'saves the record', 'sorts by date', 'handles an empty list', 'rejects invalid input', 'shows an error for a missing id',
  'keeps the order', 'formats the price', 'updates the count', 'loads the next page', 'merges two lists', 'retries after a timeout'];
const pick = (r, a) => a[Math.floor(r() * a.length)], ms = r => Math.floor(r() * 40) + 1;
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
const slug = s => s.replace(/\W+/g, '_');

// name: { command, make(r) -> lines, fails: [ [lines], ... ] }
export const FORMATS = {
  jest: { command: 'npm test', make: r => ['> shop@1.0.0 test', '> jest --verbose', '',
    ...many(24, i => [`PASS src/${AREAS[i % 10]}/${AREAS[i % 7]}${i}.test.js`, `  ${AREAS[i % 10]}`, ...many(9, () => `    ✓ ${pick(r, VERBS)} (${ms(r)} ms)`), '']),
    'Test Suites: 24 passed, 24 total', 'Tests:       216 passed, 216 total', 'Snapshots:   0 total', 'Time:        8.412 s', 'Ran all test suites.'],
    fails: [['FAIL src/cart/total.test.js', '  ● cart › adds tax', '', '    expect(received).toBe(expected) // Object.is equality', '', '    Expected: 108', '    Received: 100', '', '      14 |   const t = total(cart);', '    > 15 |   expect(t).toBe(108);', '         |             ^', '      at Object.toBe (src/cart/total.test.js:15:13)'],
      ['    ✕ applies the discount (6 ms)'], ['  console.log', '    totals differ by 8 at src/cart/total.js:41']] },
  vitest: { command: 'npx vitest run', make: r => [' RUN  v3.2.4 /repo', '', ...many(160, i => ` ✓ src/${AREAS[i % 10]}/${AREAS[i % 7]}${i}.test.ts (${ms(r)} tests) ${ms(r)}ms`), '', ' Test Files  160 passed (160)', '      Tests  3180 passed (3180)', '   Duration  9.61s'],
    fails: [[' ❯ src/users/name.test.ts (12 tests | 1 failed) 31ms', '   × trims the name 5ms', "     → expected 'Ann ' to be 'Ann'"], [' ✓ src/users/age.test.ts (12 tests | 2 skipped) 9ms'], ['stdout | src/users/name.test.ts', 'got NaN for age']] },
  pytest: { command: 'python -m pytest -v', make: r => ['============================= test session starts ==============================', 'platform linux -- Python 3.12.4, pytest-8.3.2, pluggy-1.5.0', 'collected 240 items', '',
    ...many(240, i => `tests/test_${AREAS[i % 10]}.py::test_${slug(pick(r, VERBS))}_${i} PASSED${' '.repeat(12)}[${String(Math.floor((i + 1) / 2.4)).padStart(3)}%]`), '', '============================= 240 passed in 12.31s ============================='],
    fails: [['tests/test_cart.py::test_total FAILED                                  [ 41%]'], ['=================================== FAILURES ===================================', '__________________________________ test_total __________________________________', '    def test_total():', '>       assert total([4, 5]) == 9', 'E       assert 8 == 9', 'E        +  where 8 = total([4, 5])', 'tests/test_cart.py:12: AssertionError'], ['tests/test_users.py::test_name ERROR                                   [ 42%]'], ['tests/test_users.py::test_old XPASS(strict)                            [ 43%]']] },
  pytestDots: { command: 'pytest', make: () => ['collected 6000 items', '', ...many(90, i => `tests/unit/test_${AREAS[i % 10]}_${i}.py ${'.'.repeat(56)} [${String(Math.floor(i / 0.9)).padStart(3)}%]`), '', '6000 passed in 41.02s'],
    fails: [[`tests/unit/test_tax.py ${'.'.repeat(30)}F${'.'.repeat(25)} [ 50%]`], [`${'.'.repeat(40)}E${'.'.repeat(20)} [ 51%]`], [`tests/unit/test_z.py ..s.. [ 52%]`]] },
  unittest: { command: 'python3 -m unittest -v', make: r => [...many(170, i => `test_${slug(pick(r, VERBS))}_${i} (tests.test_${AREAS[i % 10]}.Test${i % 10}.test_${i}) ... ok`), '', '-'.repeat(70), 'Ran 170 tests in 0.412s', '', 'OK'],
    fails: [['test_total (tests.test_cart.TestCart.test_total) ... FAIL'], ['ERROR: test_name (tests.test_users.TestUsers.test_name)', '-'.repeat(70), 'Traceback (most recent call last):', '  File "/repo/tests/test_users.py", line 9, in test_name', '    self.name()', "AttributeError: 'NoneType' object has no attribute 'strip'"], ['test_b (tests.test_users.TestUsers.test_b) ... printed 7, wanted 9', 'ok']] },
  cargo: { command: 'cargo test', make: r => [...many(110, i => `   Compiling ${pick(r, ['serde', 'tokio', 'regex', 'bytes', 'syn', 'rand'])}-${i} v1.${i}.0`), '    Finished `test` profile [unoptimized + debuginfo] target(s) in 22.10s', '     Running unittests src/lib.rs (target/debug/deps/shop-1a2b)', '', 'running 130 tests',
    ...many(130, i => `test ${AREAS[i % 10]}::tests::${slug(pick(r, VERBS))}_${i} ... ok`), '', 'test result: ok. 130 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.31s'],
    fails: [['test cart::tests::total ... FAILED'], ['error[E0308]: mismatched types', '  --> src/cart.rs:14:9', '   |', '14 |         "8"', '   |         ^^^ expected `u32`, found `&str`'], ["thread 'cart::tests::total' panicked at src/cart.rs:40:9:", 'assertion `left == right` failed', '  left: 8', ' right: 9'], ['warning: unused variable: `tax`', '  --> src/cart.rs:3:9']] },
  go: { command: 'go test -v ./...', make: r => many(12, p => [...many(14, i => { const t = `Test${AREAS[i % 10]}${i}`; return [`=== RUN   ${t}`, `--- PASS: ${t} (0.0${ms(r) % 10}s)`]; }), 'PASS', `ok  \texample.com/shop/${AREAS[p % 10]}${p}\t0.${ms(r)}s`]),
    fails: [['=== RUN   TestTotal', '    cart_test.go:21: got 8, want 9', '--- FAIL: TestTotal (0.00s)'], ['=== RUN   TestNames', '    names_test.go:8: Ann vs Bob', '--- FAIL: TestNames (0.00s)', 'FAIL', 'FAIL\texample.com/shop/names\t0.004s'], ['# example.com/shop/tax', './tax.go:9:2: undefined: rate'], ['==================', 'WARNING: DATA RACE', 'Write at 0x00c0000b4010 by goroutine 8:']] },
  maven: { command: 'mvn test', make: r => ['[INFO] Scanning for projects...', ...many(80, i => [`[INFO] Downloading from central: https://repo.example.org/m2/lib${i}/1.${i}/lib${i}-1.${i}.pom`, `[INFO] Downloaded from central: https://repo.example.org/m2/lib${i}/1.${i}/lib${i}-1.${i}.pom (2.${i} kB at 90 kB/s)`]),
    ...many(40, i => [`[INFO] Running com.shop.${AREAS[i % 10]}.Case${i}Test`, `[INFO] Tests run: ${ms(r)}, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.0${ms(r)} s -- in com.shop.${AREAS[i % 10]}.Case${i}Test`]), '[INFO] ', '[INFO] Tests run: 612, Failures: 0, Errors: 0, Skipped: 0', '[INFO] BUILD SUCCESS'],
    fails: [['[INFO] Running com.shop.cart.TotalTest', '[ERROR] Tests run: 4, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 0.04 s <<< FAILURE! -- in com.shop.cart.TotalTest', '[ERROR] com.shop.cart.TotalTest.adds -- Time elapsed: 0.01 s <<< FAILURE!', 'org.opentest4j.AssertionFailedError: expected: <9> but was: <8>', '\tat com.shop.cart.TotalTest.adds(TotalTest.java:17)'], ['[WARNING] Tests run: 3, Failures: 0, Errors: 0, Skipped: 1, Time elapsed: 0.01 s -- in com.shop.OldTest']] },
  gradle: { command: './gradlew test', make: r => [...many(90, i => `> Task :${AREAS[i % 10]}${i}:compileJava UP-TO-DATE`), ...many(110, i => `${AREAS[i % 10]}Test > ${pick(r, VERBS)} ${i} PASSED`), '', 'BUILD SUCCESSFUL in 14s', '61 actionable tasks: 3 executed, 58 up-to-date'],
    fails: [['> Task :cart:compileJava', '/repo/Cart.java:9: note: rate is never read'], ['cartTest > adds tax FAILED', '    org.junit.ComparisonFailure: expected:<9> but was:<8>', '        at cartTest.adds(cartTest.java:17)'], ['> Task :cart:test FAILED']] },
  npmInstall: { command: 'npm ci --loglevel http', make: r => [...many(210, i => `npm http fetch GET 200 https://registry.example.org/${pick(r, ['left', 'right', 'tiny', 'fast'])}-${pick(r, ['pad', 'glob', 'color'])}-${i} ${ms(r)}ms (cache hit)`), '', 'added 210 packages, and audited 211 packages in 4s', '', 'found 0 vulnerabilities'],
    fails: [['npm error code ERESOLVE', 'npm error ERESOLVE unable to resolve dependency tree'], ['npm warn deprecated old-glob@7.0.0: no longer supported'], ['npm http fetch GET 404 https://registry.example.org/not-there 31ms'], ['3 high severity vulnerabilities']] },
  cmake: { command: 'cmake --build build', make: () => [...many(180, i => `[${String(Math.floor((i + 1) / 1.8)).padStart(3)}%] Building CXX object src/CMakeFiles/shop.dir/${AREAS[i % 10]}_${i}.cpp.o`), '[100%] Built target shop'],
    fails: [['/repo/src/cart.cpp:14:10: error: no member named \'tax\' in \'Cart\'', '   14 |   return c.tax;', '      |          ~ ^'], ['ld: symbol(s) not found for architecture arm64'], ['/repo/src/cart.cpp:3:7: warning: unused variable \'x\' [-Wunused-variable]'], ['make[2]: *** [src/CMakeFiles/shop.dir/cart.cpp.o] Error 1']] },
  logs: { command: 'docker logs api', make: r => many(40, i => many(9, k => `2026-01-05T10:${String(i).padStart(2, '0')}:${String(k * 6).padStart(2, '0')}Z GET /health 200`)),
    fails: [['2026-01-05T10:20:01Z worker 3 stopped answering'], ['2026-01-05T10:20:01Z ERROR db: connection refused'], ['2026-01-05T10:20:01Z GET /health 503']] },
};

// Problems that could turn up in any output, many with no "error" word at all.
export const ANYWHERE = [
  ['Segmentation fault: 11'], ['Killed'], ['1 != 2'], ['got 7 wanted 9'], ['src/a.c:12: something odd here'], ['Échec du test : total incorrect'], ['テストに失敗しました'],
  ['zsh: command not found: jest'], ['✓ 3 of 5 checks passed'], ['PASS 11/12'], ['ok 4 - adds # TODO later'], ['ok 5 - adds # SKIP no db'], ['Bus error: 10'], ['heap out of memory'],
  ['\u001b[31m✕ red cross with colour\u001b[39m'], ['Process completed with exit code 1.'], ['{"level":"error","msg":"boom"}'], ['panic: runtime error: index out of range [3] with length 3', '', 'goroutine 1 [running]:', 'main.main()', '\t/repo/main.go:9 +0x1d'],
  ['AssertionError [ERR_ASSERTION]: 8 == 9', '    at total (/repo/a.js:4:9)', '    at run (/repo/b.js:7:2)'], ['test cart ... ok?'], ['Tests:       1 pending, 215 passed, 216 total'],
];
