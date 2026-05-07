# @atticlmr/pyknow

Generate a Pyknow relationship graph from a Python project.

```bash
npx @atticlmr/pyknow scan ./my-python-project --out graph.json
```

The CLI emits `pyknow.ir.v1` JSON with file, class, function, library, and unresolved nodes.
