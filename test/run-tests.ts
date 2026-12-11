import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registeredTests } from './harness.ts';

const testRoot = fileURLToPath(new URL('.', import.meta.url));

function collectTestFiles(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.tmp') {
        continue;
      }
      files.push(...collectTestFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

const files = collectTestFiles(testRoot);
for (const file of files) {
  await import(pathToFileURL(file).href);
}

const cases = registeredTests();
const failures: string[] = [];
let passed = 0;

process.stdout.write(`running ${cases.length} test(s) from ${files.length} file(s)\n\n`);
for (const testCase of cases) {
  try {
    await testCase.body();
    passed += 1;
    process.stdout.write(`  ok    ${testCase.name}\n`);
  } catch (error) {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    failures.push(`${testCase.name}\n${message.split('\n').map((line) => `        ${line}`).join('\n')}`);
    process.stdout.write(`  FAIL  ${testCase.name}\n`);
  }
}

process.stdout.write('\n');
if (failures.length > 0) {
  process.stderr.write(`${failures.length} failing test(s):\n\n`);
  for (const failure of failures) {
    process.stderr.write(`${failure}\n\n`);
  }
  process.stderr.write(`${passed}/${cases.length} passed\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${passed}/${cases.length} passed\n`);
}
