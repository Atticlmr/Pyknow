# Pyknow

Pyknow analyzes Python projects and emits an intermediate representation for code relationship visualization.

The main implementation is now all JavaScript/TypeScript:

- `packages/ir`: shared `pyknow.ir.v1` TypeScript schema.
- `packages/pyknow`: Node/TypeScript CLI scanner.
- `viewer`: React Flow + ELK interactive graph viewer.

The old C++ prototype is still in `core/`, but it is no longer the default path.

## Install

```bash
npm install
```

## Build

```bash
npm run build
```

## Generate IR

```bash
npm run scan -- examples/sample_project --out viewer/public/sample-ir.json
```

## Run the Viewer

```bash
npm run viewer
```

Open:

```text
http://localhost:5173/
```

The viewer loads `/sample-ir.json` by default.

## IR Model

Pyknow keeps relationships stable by separating containment from directed edges:

- Containment: `node.parent`
- Directed relationships: `edge.source`, `edge.target`, `edge.kind`
- External Python imports: `library` nodes such as `lib:json`
- Truly unknown local/dynamic calls: `unresolved` nodes

This lets the viewer drag nodes without changing the semantic relationship graph.
