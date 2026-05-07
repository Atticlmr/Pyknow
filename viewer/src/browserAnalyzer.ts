import type { PyknowEdge, PyknowGraph, PyknowNode } from '@atticlmr/pyknow-ir';

interface SourceFile {
  path: string;
  text: string;
}

interface FileInfo extends SourceFile {
  fileId: string;
  moduleName: string;
  imports: Map<string, string>;
  importModules: Array<{ moduleName: string; label: string }>;
  definitions: Map<string, string>;
}

interface FunctionInfo {
  id: string;
  qualifiedName: string;
  indent: number;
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

function normalizeFilePath(value: string) {
  return value.replaceAll('\\', '/').replace(/^\/+/, '');
}

function stripSelectedFolder(value: string) {
  const normalized = normalizeFilePath(value);
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return normalized;
  return parts.slice(1).join('/');
}

function moduleNameFromPath(filePath: string) {
  return filePath
    .replace(/\.py$/, '')
    .split('/')
    .filter((part) => part !== '__init__')
    .join('.');
}

function leadingSpaces(line: string) {
  let count = 0;
  for (const char of line) {
    if (char === ' ') count += 1;
    else if (char === '\t') count += 4;
    else break;
  }
  return count;
}

function stripInlineComment(line: string) {
  let single = false;
  let double = false;
  let escaped = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (char === "'" && !double) {
      single = !single;
      continue;
    }
    if (char === '"' && !single) {
      double = !double;
      continue;
    }
    if (char === '#' && !single && !double) {
      return line.slice(0, index);
    }
  }

  return line;
}

function splitImportList(text: string) {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part !== '*');
}

function importNameAndAlias(text: string) {
  const [name, alias] = text.split(/\s+as\s+/);
  return {
    name: name.trim(),
    alias: (alias ?? name.split('.')[0]).trim(),
  };
}

function joinModule(left: string, right: string) {
  if (!left) return right;
  if (!right) return left;
  return `${left}.${right}`;
}

function relativeModuleBase(currentModule: string, dots: number) {
  const parts = currentModule.split('.');
  return parts.slice(0, Math.max(0, parts.length - dots)).join('.');
}

function shouldSkipPath(filePath: string) {
  return filePath.split('/').some((part) => ignoredDirectories.has(part));
}

export async function readPythonFolder(files: FileList) {
  const sourceFiles: SourceFile[] = [];

  for (const file of Array.from(files)) {
    const browserPath = file.webkitRelativePath || file.name;
    const relativePath = stripSelectedFolder(browserPath);
    if (!relativePath.endsWith('.py') || shouldSkipPath(relativePath)) {
      continue;
    }

    sourceFiles.push({
      path: relativePath,
      text: await file.text(),
    });
  }

  return analyzeSourceFiles(sourceFiles);
}

export function analyzeSourceFiles(sourceFiles: SourceFile[]): PyknowGraph {
  const graph: PyknowGraph = {
    schema: 'pyknow.ir.v1',
    nodes: [],
    edges: [],
  };
  const nodeIds = new Set<string>();
  const moduleToFileId = new Map<string, string>();
  const qualifiedToNodeId = new Map<string, string>();
  const externalImports = new Map<string, string>();
  let edgeCounter = 0;

  const addNode = (node: PyknowNode) => {
    if (nodeIds.has(node.id)) return;
    nodeIds.add(node.id);
    graph.nodes.push(node);
  };

  const addEdge = (kind: string, source: string, target: string, label: string, unresolved: boolean) => {
    if (!source || !target || source === target) return;

    if (unresolved && !nodeIds.has(target)) {
      addNode({
        id: target,
        kind: 'unresolved',
        label: target.replace(/^unresolved:/, ''),
        path: '',
        parent: '',
        line: 0,
      });
    }

    const edge: PyknowEdge = {
      id: `edge:${++edgeCounter}`,
      kind,
      source,
      target,
      label,
      unresolved,
    };
    graph.edges.push(edge);
  };

  const files: FileInfo[] = sourceFiles
    .map((file) => {
      const cleanPath = normalizeFilePath(file.path);
      const fileId = `file:${cleanPath}`;
      const moduleName = moduleNameFromPath(cleanPath);
      moduleToFileId.set(moduleName, fileId);
      addNode({
        id: fileId,
        kind: 'file',
        label: cleanPath.split('/').at(-1) ?? cleanPath,
        path: cleanPath,
        parent: '',
        line: 1,
      });
      return {
        ...file,
        path: cleanPath,
        fileId,
        moduleName,
        imports: new Map<string, string>(),
        importModules: [],
        definitions: new Map<string, string>(),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  const resolveImportTarget = (moduleName: string) => {
    let current = moduleName;
    while (current) {
      const fileId = moduleToFileId.get(current);
      if (fileId) return fileId;
      const dot = current.lastIndexOf('.');
      if (dot < 0) break;
      current = current.slice(0, dot);
    }
    return '';
  };

  const libraryId = (moduleName: string) => {
    const rootName = moduleName.split('.')[0] || moduleName;
    const id = `lib:${rootName}`;
    if (!nodeIds.has(id)) {
      addNode({
        id,
        kind: 'library',
        label: rootName,
        path: moduleName,
        parent: '',
        line: 0,
      });
    }
    return id;
  };

  const resolveCallTarget = (file: FileInfo, callName: string) => {
    const direct = file.definitions.get(callName);
    if (direct) return direct;

    const first = callName.split('.')[0];
    const local = file.definitions.get(first);
    if (local) return local;

    const imported = file.imports.get(first);
    if (imported) {
      const rest = callName.length > first.length ? callName.slice(first.length + 1) : '';
      const qualified = joinModule(imported, rest);
      const target = qualifiedToNodeId.get(qualified);
      if (target) return target;

      const moduleFile = resolveImportTarget(imported);
      if (moduleFile && !rest) return moduleFile;

      const external = externalImports.get(first);
      if (external) return libraryId(external);
    }

    if (builtinCallableNames.has(callName)) return libraryId('builtins');

    return qualifiedToNodeId.get(joinModule(file.moduleName, callName)) ?? '';
  };

  for (const file of files) {
    const classStack: Array<{ indent: number; qualifiedName: string }> = [];
    const lines = file.text.split(/\r?\n/);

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
          if (!resolveImportTarget(imported.name)) {
            externalImports.set(imported.alias, imported.name);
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
          if (!resolveImportTarget(qualifiedImport) && !resolveImportTarget(base)) {
            externalImports.set(imported.alias, qualifiedImport);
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
        addNode({
          id,
          kind: 'class',
          label: name,
          path: file.path,
          parent: file.fileId,
          line: index + 1,
        });
        qualifiedToNodeId.set(qualifiedName, id);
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
        addNode({
          id,
          kind: 'function',
          label: `${name}()`,
          path: file.path,
          parent,
          line: index + 1,
        });
        qualifiedToNodeId.set(qualifiedName, id);
        file.definitions.set(name, id);
      }
    });
  }

  for (const file of files) {
    const seen = new Set<string>();
    for (const importModule of file.importModules) {
      const target = resolveImportTarget(importModule.moduleName) || libraryId(importModule.moduleName);
      if (seen.has(target)) continue;
      seen.add(target);
      addEdge('import', file.fileId, target, importModule.label, false);
    }
  }

  for (const file of files) {
    const classStack: Array<{ indent: number; qualifiedName: string }> = [];
    const seenEdges = new Set<string>();
    let current: FunctionInfo | null = null;

    for (const line of file.text.split(/\r?\n/)) {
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
        continue;
      }

      if (current && stripped && indent <= current.indent) {
        current = null;
      }

      if (!current || !stripped) {
        continue;
      }

      for (const match of raw.matchAll(/([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\(/g)) {
        const callName = match[1];
        const first = callName.split('.')[0];
        if (ignoredCalls.has(first) || callName === current.qualifiedName) {
          continue;
        }

        const target = resolveCallTarget(file, callName);
        const actualTarget = target || `unresolved:${callName}`;
        const key = `${current.id}->${actualTarget}`;
        if (seenEdges.has(key)) continue;
        seenEdges.add(key);
        addEdge('call', current.id, actualTarget, callName, !target);
      }
    }
  }

  return graph;
}
