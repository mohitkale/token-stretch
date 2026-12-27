| Output (synthetic) | Characters before | After | Hidden | Planted failures kept | Kept by `tail -n 100` |
| :- | -: | -: | -: | -: | -: |
| jest (`npm test`) | 8,510 | 5,237 | 38% | 144 of 144 | 48 of 144 |
| vitest (`npx vitest run`) | 7,759 | 619 | 92% | 144 of 144 | 72 of 144 |
| pytest (`python -m pytest -v`) | 18,510 | 9,027 | 51% | 150 of 150 | 50 of 150 |
| pytestDots (`pytest`) | 8,467 | 1,064 | 87% | 144 of 144 | 144 of 144 |
| unittest (`python3 -m unittest -v`) | 12,081 | 6,207 | 49% | 144 of 144 | 72 of 144 |
| cargo (`cargo test`) | 10,038 | 3,580 | 64% | 150 of 150 | 50 of 150 |
| go (`go test -v ./...`) | 9,423 | 841 | 91% | 150 of 150 | 50 of 150 |
| maven (`mvn test`) | 21,768 | 1,072 | 95% | 138 of 138 | 46 of 138 |
| gradle (`./gradlew test`) | 8,570 | 3,289 | 62% | 144 of 144 | 48 of 144 |
| npmInstall (`npm ci --loglevel http`) | 17,393 | 995 | 94% | 150 of 150 | 50 of 150 |
| cmake (`cmake --build build`) | 12,280 | 1,020 | 92% | 150 of 150 | 75 of 150 |
| logs (`docker logs api`) | 13,319 | 632 | 95% | 144 of 144 | 48 of 144 |
| **All** | 148,118 | 33,583 | 77% | 1752 of 1752 | 753 of 1752 |

No planted failure was lost.

Outputs shorter than 4,000 characters are never touched.
