import fs from 'node:fs/promises';
import path from 'node:path';
import type { PyknowEdge, PyknowGraph, PyknowNode } from '@atticlmr/pyknow-ir';
import {
  fileId,
  importNameAndAlias,
  joinModule,
  leadingSpaces,
  moduleNameFromPath,
  normalizePath,
  relativeModuleBase,
  splitImportList,
  stripInlineComment,
} from './pathUtils.js';

interface FunctionInfo {
  id: string;
  qualifiedName: string;
  indent: number;
}

interface FileInfo {
  path: string;
  fileId: string;
  moduleName: string;
  imports: Map<string, string>;
  importModules: Array<{ moduleName: string; label: string }>;
  definitions: Map<string, string>;
}

const ignoredDirectories = new Set([
  '.git',
  '.venv',
  'venv',
  '__pycache__',
  '.mypy_cache',
  '.pytest_cache',
  'node_modules',
]);

const ignoredCalls = new Set([
  'if',
  'for',
  'while',
  'with',
  'return',
  'print',
  'len',
  'range',
  'str',
  'int',
  'float',
  'dict',
  'list',
  'set',
  'tuple',
  'super',
  'isinstance',
  'hasattr',
]);

const builtinCallableNames = new Set([
  'ArithmeticError',
  'AssertionError',
  'AttributeError',
  'BaseException',
  'ConnectionError',
  'EOFError',
  'Exception',
  'FileExistsError',
  'FileNotFoundError',
  'ImportError',
  'IndexError',
  'KeyError',
  'LookupError',
  'NameError',
  'NotImplementedError',
  'OSError',
  'RuntimeError',
  'StopIteration',
  'SyntaxError',
  'SystemExit',
  'TimeoutError',
  'TypeError',
  'ValueError',
  'Warning',
  'abs',
  'all',
  'any',
  'bool',
  'bytes',
  'callable',
  'chr',
  'classmethod',
  'complex',
  'enumerate',
  'filter',
  'format',
  'frozenset',
  'getattr',
  'globals',
  'hash',
  'hex',
  'id',
  'input',
  'iter',
  'locals',
  'map',
  'max',
  'min',
  'next',
  'object',
  'open',
  'ord',
  'property',
  'repr',
  'reversed',
  'round',
  'slice',
  'sorted',
  'staticmethod',
  'sum',
  'type',
  'vars',
  'zip',
]);

export class Analyzer {
  private readonly root: string;

  private readonly graph: PyknowGraph = {
    schema: 'pyknow.ir.v1',
    nodes: [],
    edges: [],
  };

  private readonly files: FileInfo[] = [];

  private readonly nodeIds = new Set<string>();

  private readonly moduleToFileId = new Map<string, string>();

  private readonly qualifiedToNodeId = new Map<string, string>();

  private readonly externalImports = new Map<string, string>();

  private edgeCounter = 0;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  async analyze() {
    await this.collectFiles(this.root);
    this.files.sort((a, b) => a.path.localeCompare(b.path));

    for (const file of this.files) {
      await this.indexFile(file);
    }

    for (const file of this.files) {
      this.addImportEdges(file);
    }

    for (const file of this.files) {
      await this.parseCalls(file);
    }

    return this.graph;
  }

  private async collectFiles(directory: string) {
    const entries = await fs.readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) {
          await this.collectFiles(fullPath);
        }
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith('.py')) {
        continue;
      }

      const moduleName = moduleNameFromPath(this.root, fullPath);
      const id = fileId(this.root, fullPath);
      const info: FileInfo = {
        path: fullPath,
        fileId: id,
        moduleName,
        imports: new Map(),
        importModules: [],
        definitions: new Map(),
      };

      this.moduleToFileId.set(moduleName, id);
      this.addNode({
        id,
        kind: 'file',
        label: path.basename(fullPath),
        path: normalizePath(path.relative(this.root, fullPath)),
        parent: '',
        line: 1,
      });
      this.files.push(info);
    }
  }

  private async readLines(file: FileInfo) {
    return (await fs.readFile(file.path, 'utf8')).split(/\r?\n/);
  }

  private async indexFile(file: FileInfo) {
    const lines = await this.readLines(file);
    const classStack: Array<{ indent: number; qualifiedName: string }> = [];

    lines.forEach((line, index) => {
      const raw = stripInlineComment(line);
      const importMatch = raw.match(/^\s*import\s+(.+)$/);
      const fromImportMatch = raw.match(/^\s*from\s+([.\w]+)\s+import\s+(.+)$/);
      const classMatch = raw.match(/^(\s*)class\s+([A-Za-z_]\w*)\b/);
      const defMatch = raw.match(/^(\s*)(?:async\s+def|def)\s+([A-Za-z_]\w*)\s*\(/);

      if (importMatch) {
        for (const item of splitImportList(importMatch[1])) {
          const imported = importNameAndAlias(item);
        file.imports.set(imported.alias, imported.name);
        if (!this.resolveImportTarget(imported.name)) {
          this.externalImports.set(imported.alias, imported.name);
        }
        file.importModules.push({ moduleName: imported.name, label: imported.name });
        }
        return;
      }

      if (fromImportMatch) {
        const [, moduleText, namesText] = fromImportMatch;
        const dots = moduleText.match(/^\.+/)?.[0].length ?? 0;
        const moduleName = moduleText.slice(dots);
        const base = dots > 0 ? joinModule(relativeModuleBase(file.moduleName, dots), moduleName) : moduleName;

        for (const item of splitImportList(namesText)) {
          const imported = importNameAndAlias(item);
          const qualifiedImport = joinModule(base, imported.name);
          file.imports.set(imported.alias, qualifiedImport);
          if (!this.resolveImportTarget(qualifiedImport) && !this.resolveImportTarget(base)) {
            this.externalImports.set(imported.alias, qualifiedImport);
          }
        }

        file.importModules.push({ moduleName: base, label: moduleText });
        return;
      }

      if (classMatch) {
        const indent = classMatch[1].length;
        while (classStack.length && classStack[classStack.length - 1].indent >= indent) {
          classStack.pop();
        }

        const name = classMatch[2];
        const qualifiedName = joinModule(file.moduleName, name);
        const id = `class:${qualifiedName}`;
        this.addNode({
          id,
          kind: 'class',
          label: name,
          path: normalizePath(path.relative(this.root, file.path)),
          parent: file.fileId,
          line: index + 1,
        });
        this.qualifiedToNodeId.set(qualifiedName, id);
        file.definitions.set(name, id);
        classStack.push({ indent, qualifiedName });
        return;
      }

      if (defMatch) {
        const indent = defMatch[1].length;
        while (classStack.length && classStack[classStack.length - 1].indent >= indent) {
          classStack.pop();
        }

        const name = defMatch[2];
        const parentQualified = classStack.length ? classStack[classStack.length - 1].qualifiedName : file.moduleName;
        const qualifiedName = joinModule(parentQualified, name);
        const id = `func:${qualifiedName}`;
        const parent = classStack.length ? `class:${classStack[classStack.length - 1].qualifiedName}` : file.fileId;
        this.addNode({
          id,
          kind: 'function',
          label: `${name}()`,
          path: normalizePath(path.relative(this.root, file.path)),
          parent,
          line: index + 1,
        });
        this.qualifiedToNodeId.set(qualifiedName, id);
        file.definitions.set(name, id);
      }
    });
  }

  private async parseCalls(file: FileInfo) {
    const lines = await this.readLines(file);
    const classStack: Array<{ indent: number; qualifiedName: string }> = [];
    const seenEdges = new Set<string>();
    let current: FunctionInfo | null = null;

    lines.forEach((line) => {
      const raw = stripInlineComment(line);
      const stripped = raw.trim();
      const indent = leadingSpaces(raw);
      const classMatch = raw.match(/^(\s*)class\s+([A-Za-z_]\w*)\b/);
      const defMatch = raw.match(/^(\s*)(?:async\s+def|def)\s+([A-Za-z_]\w*)\s*\(/);

      if (classMatch) {
        while (classStack.length && classStack[classStack.length - 1].indent >= indent) {
          classStack.pop();
        }
        classStack.push({
          indent,
          qualifiedName: joinModule(file.moduleName, classMatch[2]),
        });
      }

      if (defMatch) {
        while (classStack.length && classStack[classStack.length - 1].indent >= indent) {
          classStack.pop();
        }
        const parentQualified = classStack.length ? classStack[classStack.length - 1].qualifiedName : file.moduleName;
        const qualifiedName = joinModule(parentQualified, defMatch[2]);
        current = {
          id: `func:${qualifiedName}`,
          qualifiedName,
          indent,
        };
        return;
      }

      if (current && stripped && indent <= current.indent) {
        current = null;
      }

      if (!current || !stripped) {
        return;
      }

      for (const match of raw.matchAll(/([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\(/g)) {
        const callName = match[1];
        const first = callName.split('.')[0];
        if (ignoredCalls.has(first) || callName === current.qualifiedName) {
          continue;
        }

        const target = this.resolveCallTarget(file, callName);
        const unresolved = !target;
        const actualTarget = target || `unresolved:${callName}`;
        const key = `${current.id}->${actualTarget}`;
        if (seenEdges.has(key)) {
          continue;
        }
        seenEdges.add(key);
        this.addEdge('call', current.id, actualTarget, callName, unresolved);
      }
    });
  }

  private addImportEdges(file: FileInfo) {
    const seen = new Set<string>();

    for (const importModule of file.importModules) {
      const target = this.resolveImportTarget(importModule.moduleName) || this.libraryId(importModule.moduleName);
      if (seen.has(target)) {
        continue;
      }
      seen.add(target);
      this.addEdge('import', file.fileId, target, importModule.label, false);
    }
  }

  private resolveImportTarget(moduleName: string) {
    let current = moduleName;
    while (current) {
      const fileIdValue = this.moduleToFileId.get(current);
      if (fileIdValue) return fileIdValue;
      const dot = current.lastIndexOf('.');
      if (dot < 0) break;
      current = current.slice(0, dot);
    }
    return '';
  }

  private resolveCallTarget(file: FileInfo, callName: string) {
    const direct = file.definitions.get(callName);
    if (direct) return direct;

    const first = callName.split('.')[0];
    const local = file.definitions.get(first);
    if (local) return local;

    const imported = file.imports.get(first);
    if (imported) {
      const rest = callName.length > first.length ? callName.slice(first.length + 1) : '';
      const qualified = joinModule(imported, rest);
      const target = this.qualifiedToNodeId.get(qualified);
      if (target) return target;

      const moduleFile = this.resolveImportTarget(imported);
      if (moduleFile && !rest) return moduleFile;

      const external = this.externalImports.get(first);
      if (external) return this.libraryId(external);
    }

    if (builtinCallableNames.has(callName)) return this.libraryId('builtins');

    return this.qualifiedToNodeId.get(joinModule(file.moduleName, callName)) ?? '';
  }

  private libraryId(moduleName: string) {
    const rootName = moduleName.split('.')[0] || moduleName;
    const id = `lib:${rootName}`;
    if (!this.nodeIds.has(id)) {
      this.addNode({
        id,
        kind: 'library',
        label: rootName,
        path: moduleName,
        parent: '',
        line: 0,
      });
    }
    return id;
  }

  private addNode(node: PyknowNode) {
    if (this.nodeIds.has(node.id)) return;
    this.nodeIds.add(node.id);
    this.graph.nodes.push(node);
  }

  private addEdge(kind: string, source: string, target: string, label: string, unresolved: boolean) {
    if (!source || !target || source === target) return;

    if (unresolved && !this.nodeIds.has(target)) {
      this.addNode({
        id: target,
        kind: 'unresolved',
        label: target.replace(/^unresolved:/, ''),
        path: '',
        parent: '',
        line: 0,
      });
    }

    const edge: PyknowEdge = {
      id: `edge:${++this.edgeCounter}`,
      kind,
      source,
      target,
      label,
      unresolved,
    };
    this.graph.edges.push(edge);
  }
}
