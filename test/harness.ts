import assert from 'node:assert/strict';

/** Minimal dependency-free test framework: registration + assertions. */

export type TestBody = () => void | Promise<void>;

export interface TestCase {
  readonly name: string;
  readonly body: TestBody;
}

const registeredCases: TestCase[] = [];

/** Registers one test case. Every `*.test.ts` file under test/ is auto-loaded. */
export function test(name: string, body: TestBody): void {
  registeredCases.push({ name, body });
}

export function registeredTests(): readonly TestCase[] {
  return registeredCases;
}

export function assertEquals<T>(actual: T, expected: T, message?: string): void {
  assert.deepStrictEqual(actual, expected, message);
}

export function assertEqual(actual: unknown, expected: unknown, message?: string): void {
  assert.strictEqual(actual, expected, message);
}

export function assertTrue(value: boolean, message?: string): void {
  assert.ok(value, message);
}

export function assertIncludes(haystack: string, needle: string, message?: string): void {
  assert.ok(
    haystack.includes(needle),
    message ?? `expected ${JSON.stringify(haystack)} to include ${JSON.stringify(needle)}`,
  );
}

export function assertNotIncludes(haystack: string, needle: string, message?: string): void {
  assert.ok(
    !haystack.includes(needle),
    message ?? `expected ${JSON.stringify(haystack)} not to include ${JSON.stringify(needle)}`,
  );
}

/**
 * Asserts that `fn` throws and that the error message equals (or contains)
 * the expected text. Returns the thrown error for further inspection.
 */
export function assertThrows(fn: () => unknown, expectedMessage?: string): Error {
  let caught: Error | null = null;
  try {
    fn();
  } catch (error) {
    caught = error instanceof Error ? error : new Error(String(error));
  }
  assert.ok(caught !== null, 'expected function to throw, but it did not');
  if (expectedMessage !== undefined) {
    assert.equal(caught.message, expectedMessage);
  }
  return caught;
}
