export type PyknowNodeKind = 'file' | 'class' | 'function' | 'library' | 'unresolved';

export interface PyknowNode {
  id: string;
  kind: PyknowNodeKind;
  label: string;
  path: string;
  parent: string;
  line: number;
}

export interface PyknowEdge {
  id: string;
  kind: 'import' | 'call' | string;
  source: string;
  target: string;
  label: string;
  unresolved: boolean;
}

export interface PyknowGraph {
  schema: 'pyknow.ir.v1';
  nodes: PyknowNode[];
  edges: PyknowEdge[];
}
