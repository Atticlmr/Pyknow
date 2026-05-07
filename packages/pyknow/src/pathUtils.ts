import path from 'node:path';

export function normalizePath(value: string) {
  return value.split(path.sep).join('/');
}

export function moduleNameFromPath(root: string, file: string) {
  const relative = normalizePath(path.relative(root, file));
  const withoutExtension = relative.replace(/\.py$/, '');
  return withoutExtension
    .split('/')
    .filter((part) => part !== '__init__')
    .join('.');
}

export function fileId(root: string, file: string) {
  return `file:${normalizePath(path.relative(root, file))}`;
}

export function leadingSpaces(line: string) {
  let count = 0;
  for (const char of line) {
    if (char === ' ') count += 1;
    else if (char === '\t') count += 4;
    else break;
  }
  return count;
}

export function stripInlineComment(line: string) {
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

export function joinModule(left: string, right: string) {
  if (!left) return right;
  if (!right) return left;
  return `${left}.${right}`;
}

export function relativeModuleBase(currentModule: string, dots: number) {
  if (dots <= 0) return currentModule;
  const parts = currentModule.split('.');
  return parts.slice(0, Math.max(0, parts.length - dots)).join('.');
}

export function splitImportList(text: string) {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part !== '*');
}

export function importNameAndAlias(text: string) {
  const [name, alias] = text.split(/\s+as\s+/);
  return {
    name: name.trim(),
    alias: (alias ?? name.split('.')[0]).trim(),
  };
}
