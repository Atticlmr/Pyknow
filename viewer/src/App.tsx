import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from '@xyflow/react';
import { FolderOpen, GitBranch, LayoutDashboard, RefreshCcw, Search } from 'lucide-react';
import type { PyknowGraph } from '@atticlmr/pyknow-ir';
import { readPythonFolder } from './browserAnalyzer';
import { CodeNode } from './CodeNode';
import { layoutGraph } from './layout';
import { toFlowGraph } from './transform';

const nodeTypes = {
  fileNode: CodeNode,
  classNode: CodeNode,
  functionNode: CodeNode,
  libraryNode: CodeNode,
  unresolvedNode: CodeNode,
};

function Viewer() {
  const [graph, setGraph] = useState<PyknowGraph | null>(null);
  const [sourceName, setSourceName] = useState('demo');
  const [query, setQuery] = useState('');
  const [edgeKind, setEdgeKind] = useState<'all' | 'import' | 'call'>('all');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [status, setStatus] = useState('Loading demo');
  const folderInputRef = useRef<HTMLInputElement>(null);

  const applyGraph = useCallback(
    async (payload: PyknowGraph, source: string) => {
      setGraph(payload);
      setSourceName(source);
      setStatus('Running ELK layout');
      const flow = toFlowGraph(payload);
      const layoutedNodes = await layoutGraph(flow.nodes, flow.edges);
      setNodes(layoutedNodes);
      setEdges(flow.edges);
      setStatus(`${source}: ${payload.nodes.length} nodes, ${payload.edges.length} edges`);
    },
    [setEdges, setNodes],
  );

  useEffect(() => {
    fetch('/sample-ir.json')
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((payload: PyknowGraph) => {
        return applyGraph(payload, 'demo');
      })
      .catch((error: Error) => {
        setStatus(`Unable to load /sample-ir.json: ${error.message}`);
      });
  }, [applyGraph]);

  const relayout = useCallback(async () => {
    if (!graph) return;
    setStatus('Running ELK layout');
    const flow = toFlowGraph(graph);
    const layoutedNodes = await layoutGraph(flow.nodes, flow.edges);
    setNodes(layoutedNodes);
    setEdges(flow.edges);
    setStatus(`${sourceName}: ${graph.nodes.length} nodes, ${graph.edges.length} edges`);
  }, [graph, setEdges, setNodes, sourceName]);

  const openFolderPicker = useCallback(() => {
    folderInputRef.current?.click();
  }, []);

  const loadFolder = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const firstPath = files[0]?.webkitRelativePath || files[0]?.name || 'selected folder';
      const folderName = firstPath.split('/')[0] || 'selected folder';
      setStatus(`Reading ${folderName}`);
      try {
        const payload = await readPythonFolder(files);
        if (payload.nodes.length === 0) {
          setStatus(`${folderName}: no Python files found`);
          return;
        }
        await applyGraph(payload, folderName);
        setQuery('');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error));
      } finally {
        if (folderInputRef.current) {
          folderInputRef.current.value = '';
        }
      }
    },
    [applyGraph],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const keptNodes = normalized
      ? nodes.filter((node) => {
          const label = String(node.data.label ?? '').toLowerCase();
          const path = String(node.data.path ?? '').toLowerCase();
          return label.includes(normalized) || path.includes(normalized) || node.id.toLowerCase().includes(normalized);
        })
      : nodes;

    const keptIds = new Set(keptNodes.map((node) => node.id));
    const keptEdges = edges.filter((edge) => {
      const kind = String(edge.data?.kind ?? '');
      const kindOk = edgeKind === 'all' || kind === edgeKind;
      return kindOk && keptIds.has(edge.source) && keptIds.has(edge.target);
    });

    return { nodes: keptNodes, edges: keptEdges };
  }, [edgeKind, edges, nodes, query]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <GitBranch size={22} />
          <div>
            <h1>Pyknow</h1>
            <p>Python relationship map</p>
          </div>
        </div>

        <label className="search-box">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search node" />
        </label>

        <input
          ref={folderInputRef}
          className="folder-input"
          type="file"
          // @ts-expect-error webkitdirectory is currently a non-standard browser directory picker attribute.
          webkitdirectory=""
          directory=""
          multiple
          onChange={(event) => void loadFolder(event.target.files)}
        />

        <button className="action-button primary-action" onClick={openFolderPicker}>
          <FolderOpen size={16} />
          Open Folder
        </button>

        <div className="segmented">
          {(['all', 'import', 'call'] as const).map((kind) => (
            <button key={kind} className={edgeKind === kind ? 'active' : ''} onClick={() => setEdgeKind(kind)}>
              {kind}
            </button>
          ))}
        </div>

        <button className="action-button" onClick={relayout}>
          <LayoutDashboard size={16} />
          Layout
        </button>

        <div className="stats">
          <div>
            <span>Visible nodes</span>
            <strong>{filtered.nodes.length}</strong>
          </div>
          <div>
            <span>Visible edges</span>
            <strong>{filtered.edges.length}</strong>
          </div>
        </div>

        <p className="status">{status}</p>
      </aside>

      <main className="canvas">
        <ReactFlow
          nodes={filtered.nodes}
          edges={filtered.edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          fitView
          minZoom={0.08}
          maxZoom={2.4}
        >
          <Background gap={24} size={1} />
          <Controls position="bottom-right" />
          <MiniMap pannable zoomable position="bottom-left" />
          <Panel position="top-right">
            <div className="canvas-chip">
              <RefreshCcw size={14} />
              Drag freely. Relations stay in IR.
            </div>
          </Panel>
        </ReactFlow>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Viewer />
    </ReactFlowProvider>
  );
}
