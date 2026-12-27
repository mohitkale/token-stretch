| Real tool | Failing test at | Exit code (tool / wrapper) | Characters before | After | Hidden | Failure lines kept |
| :- | :- | -: | -: | -: | -: | -: |
| node --test (spec) | none | 0 / 0 | 5,198 | 2,140 | 59% | - |
| node --test (spec) | start | 1 / 1 | 5,880 | 2,998 | 49% | 6 of 6 |
| node --test (spec) | middle | 1 / 1 | 6,038 | 3,401 | 44% | 6 of 6 |
| node --test (spec) | end | 1 / 1 | 6,029 | 3,021 | 50% | 6 of 6 |
| node --test (tap) | none | 0 / 0 | 16,385 | 2,868 | 82% | - |
| node --test (tap) | start | 1 / 1 | 17,078 | 3,658 | 79% | 5 of 5 |
| node --test (tap) | middle | 1 / 1 | 17,213 | 3,784 | 78% | 5 of 5 |
| node --test (tap) | end | 1 / 1 | 17,210 | 3,840 | 78% | 5 of 5 |
| python unittest -v | none | 0 / 0 | 10,250 | 3,375 | 67% | - |
| python unittest -v | start | 1 / 1 | 10,835 | 4,262 | 61% | 6 of 6 |
| python unittest -v | middle | 1 / 1 | 10,880 | 4,850 | 55% | 6 of 6 |
| python unittest -v | end | 1 / 1 | 10,841 | 3,979 | 63% | 6 of 6 |
| swift test | none | 0 / 0 | 16,324 | 1,272 | 92% | - |
| swift test | middle | 1 / 1 | 16,541 | 2,312 | 86% | 5 of 5 |

No failure line was lost and every exit code matched.
