#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { Analyzer } from './analyzer.js';

function usage() {
  console.error('Usage: pyknow scan <python_project_dir> --out <graph.json>');
}

async function main() {
  const [, , command, input, ...rest] = process.argv;

  if (command !== 'scan' || !input) {
    usage();
    process.exitCode = 1;
    return;
  }

  let outPath = '';
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if ((arg === '--out' || arg === '-o') && rest[index + 1]) {
      outPath = rest[index + 1];
      index += 1;
      continue;
    }
    console.error(`Unknown argument: ${arg}`);
    usage();
    process.exitCode = 1;
    return;
  }

  const root = path.resolve(input);
  const stat = await fs.stat(root).catch(() => null);
  if (!stat?.isDirectory()) {
    console.error(`Input path is not a directory: ${root}`);
    process.exitCode = 1;
    return;
  }

  const analyzer = new Analyzer(root);
  const graph = await analyzer.analyze();
  const json = `${JSON.stringify(graph, null, 2)}\n`;

  if (!outPath) {
    process.stdout.write(json);
    return;
  }

  await fs.mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
  await fs.writeFile(outPath, json);
  console.log(`Wrote ${graph.nodes.length} nodes and ${graph.edges.length} edges to ${outPath}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
