import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SOURCE, COPY } from '../tools/sync-shared.mjs';

const root = new URL('../', import.meta.url), read = p => fs.readFileSync(new URL(p, root), 'utf8');
const skills = fs.readdirSync(new URL('skills/', root));
const files = d => fs.readdirSync(new URL(d, root), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => `${e.parentPath}/${e.name}`);

for (const name of skills) {
  const text = read(`skills/${name}/SKILL.md`), front = /^---\n([\s\S]*?)\n---\n/.exec(text)[1];
  const fields = Object.fromEntries(front.split('\n').map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  test(`${name}: frontmatter follows the open format`, () => {
    for (const f of Object.keys(fields)) assert.ok(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'].includes(f), f);
    assert.equal(fields.name, name);
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)+$/);
    assert.ok(fields.description.length > 0 && fields.description.length <= 1024);
    assert.ok(fields.compatibility.length <= 500);
  });
  test(`${name}: no text that only works in Claude Code`, () => {
    for (const f of files(`skills/${name}/`).filter(f => f.endsWith('.md'))) {
      assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /\$ARGUMENTS|\$\{?CLAUDE_|\/token-stretch:|\b(TodoWrite|AskUserQuestion|WebFetch|MultiEdit|Bash tool|Read tool)\b/, f);
    }
  });
  test(`${name}: uses only files inside its own folder`, () => {
    for (const [, link] of [...text.matchAll(/\]\(([^)]+)\)|node (scripts\/\S+)/g)].map(m => [0, m[1] ?? m[2]])) assert.ok(fs.existsSync(new URL(`skills/${name}/${link}`, root)), link);
    for (const f of files(`skills/${name}/`).filter(f => f.endsWith('.mjs')))
      for (const [, from] of fs.readFileSync(f, 'utf8').matchAll(/from '([^']+)'/g)) assert.match(from, /^(node:|\.\/)/, `${f} imports ${from}`);
  });
  test(`${name}: SKILL.md stays small`, () => assert.ok(text.length < 4000, `${text.length} characters`));
}
test('the shared file and its copy are the same', () => assert.equal(fs.readFileSync(SOURCE, 'utf8'), fs.readFileSync(COPY, 'utf8')));
test('all manifests agree on name and version', () => {
  const a = JSON.parse(read('.claude-plugin/plugin.json')), b = JSON.parse(read('plugin.json')), m = JSON.parse(read('.claude-plugin/marketplace.json'));
  assert.deepEqual([a.name, a.version], [b.name, b.version]); assert.equal(m.plugins[0].name, a.name);
});
