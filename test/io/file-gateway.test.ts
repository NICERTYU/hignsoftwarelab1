import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { FileAccessError } from '../../src/kernel/io/FileAccessError.ts';
import { FileSystemGateway } from '../../src/kernel/io/FileSystemGateway.ts';

const tempRoot = fileURLToPath(new URL('../.tmp/io/', import.meta.url));

function ensureTempDir(): void {
  mkdirSync(tempRoot, { recursive: true });
}

function cleanup(): void {
  rmSync(tempRoot, { recursive: true, force: true });
}

test('FileSystemGateway writes and reads UTF-8 text', () => {
  ensureTempDir();
  const gateway = new FileSystemGateway();
  const path = join(tempRoot, 'round-trip.txt');
  const contents = '第一行\nsecond <line> & more\n';
  try {
    gateway.writeText(path, contents);
    assertEqual(gateway.readText(path), contents);
    assertEqual(readFileSync(path, 'utf8'), contents);
  } finally {
    cleanup();
  }
});

test('FileSystemGateway raises FileAccessError when reading a missing file', () => {
  const gateway = new FileSystemGateway();
  const path = join(tempRoot, 'does-not-exist.svg');
  const error = assertThrows(() => gateway.readText(path));
  assertTrue(error instanceof FileAccessError);
  assertEqual((error as FileAccessError).operation, 'read');
  assertEqual((error as FileAccessError).path, path);
  assertEqual(error.name, 'FileAccessError');
});

test('FileSystemGateway raises FileAccessError when the parent directory is missing', () => {
  ensureTempDir();
  const gateway = new FileSystemGateway();
  const path = join(tempRoot, 'missing-dir', 'file.svg');
  try {
    const error = assertThrows(() => gateway.writeText(path, '<svg/>'));
    assertTrue(error instanceof FileAccessError);
    assertEqual((error as FileAccessError).operation, 'write');
    assertEqual((error as FileAccessError).path, path);
  } finally {
    cleanup();
  }
});

test('FileSystemGateway round-trips multi-line SVG content', () => {
  ensureTempDir();
  const path = join(tempRoot, 'stack.svg');
  const contents = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">',
    '  <rect id="r1" x="0" y="0" width="10" height="10"/>',
    '</svg>',
    '',
  ].join('\n');
  try {
    const gateway = new FileSystemGateway();
    gateway.writeText(path, contents);
    assertEqual(gateway.readText(path), contents);
  } finally {
    cleanup();
  }
});

test('FileSystemGateway accepts an empty file and returns empty text', () => {
  ensureTempDir();
  const gateway = new FileSystemGateway();
  const path = join(tempRoot, 'empty.svg');
  try {
    writeFileSync(path, '', 'utf8');
    assertEqual(gateway.readText(path), '');
  } finally {
    cleanup();
  }
});

test('FileSystemGateway reads a file created outside the gateway', () => {
  ensureTempDir();
  const gateway = new FileSystemGateway();
  const path = join(tempRoot, 'external.txt');
  try {
    writeFileSync(path, 'external', 'utf8');
    assertEqual(gateway.readText(path), 'external');
    assertEquals(gateway.readText(path).length, 8);
  } finally {
    cleanup();
  }
});
