import { readdirSync, readFileSync } from 'node:fs';

const problems = [];
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const used = new Set([...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)]);
const rows = readFileSync('docs/dependencies.md', 'utf8').matchAll(/^\| `([^`]+)`/gm);
const listed = new Set([...rows].map((m) => m[1]));
for (const n of used)
  if (!listed.has(n)) problems.push(`${n} is missing from docs/dependencies.md`);
for (const n of listed) if (!used.has(n)) problems.push(`${n} is documented but not installed`);
// The README is the front page, for visitors. Development detail belongs in docs/development.md.
const INTERNAL = [
  [/\b(AGENTS|CLAUDE)\.md\b/, 'agent files'],
  [/\bnpm (run )?(check|test|perf|shots|eval|lint|typecheck|format)\b/, 'check and test commands'],
  [/\.github\/workflows|\bCI\b|pre-commit|\bhusky\b|\bcommitlint\b/i, 'CI and git hooks'],
  [/(^|[\s`(])dev\//, 'process notes'],
  [/\bPhase \d|\bgit (tag|push)\b/, 'plan progress or release steps'],
];
readFileSync('README.md', 'utf8')
  .split('\n')
  .forEach((line, i) => {
    for (const [pattern, what] of INTERNAL)
      if (pattern.test(line))
        problems.push(`README.md:${i + 1} has ${what}: move it to docs/development.md`);
  });
// Public text never waits on someone or points into the git-ignored process notes.
const PENDING = [
  [/\bthe person\b/i, '"the person"'],
  [/\b(waiting on|held for|until) the (person|maintainer)\b/i, 'a wait on the maintainer'],
  [/\bmaintainer('s call| decides| to (decide|confirm))/i, 'a pending decision'],
  [
    /\bfor riding on a phone\b|\bto be judged\b|\bnobody has (heard|listened|ridden)\b/i,
    'a pending check',
  ],
  [/\]\((\.\.\/)*dev\//, 'a link into dev/'],
];
const publicDocs = [
  'README.md',
  'CHANGELOG.md',
  ...readdirSync('docs')
    .filter((n) => n.endsWith('.md'))
    .map((n) => `docs/${n}`),
  ...readdirSync('docs/adr')
    .filter((n) => n.endsWith('.md'))
    .map((n) => `docs/adr/${n}`),
];
for (const file of publicDocs)
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const [pattern, what] of PENDING)
        if (pattern.test(line))
          problems.push(`${file}:${i + 1} has ${what}: reword it as a plain fact`);
    });
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('docs:check passed');
