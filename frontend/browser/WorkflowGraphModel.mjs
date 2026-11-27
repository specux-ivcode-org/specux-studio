const FLOWCHART_HEADER = /^\s*flowchart\s+(LR|RL|TB|TD|BT)\s*;?\s*$/i;
const MERMAID_ID = "[A-Za-z][A-Za-z0-9_-]*";
const NODE_DECLARATION = new RegExp(
  `^\\s*(${MERMAID_ID})\\s*\\[\\s*"((?:\\\\.|[^"\\\\])*)"\\s*\\]\\s*(?::::(${MERMAID_ID}))?\\s*;?\\s*$`
);
const DOUBLE_CIRCLE_NODE_DECLARATION = new RegExp(
  `^\\s*(${MERMAID_ID})\\s*\\(\\(\\s*"((?:\\\\.|[^"\\\\])*)"\\s*\\)\\)\\s*(?::::(${MERMAID_ID}))?\\s*;?\\s*$`
);
const STADIUM_NODE_DECLARATION = new RegExp(
  `^\\s*(${MERMAID_ID})\\s*\\(\\s*"((?:\\\\.|[^"\\\\])*)"\\s*\\)\\s*(?::::(${MERMAID_ID}))?\\s*;?\\s*$`
);
const BARE_NODE = new RegExp(
  `^\\s*(${MERMAID_ID})\\s*(?::::(${MERMAID_ID}))?\\s*;?\\s*$`
);
const EDGE_DECLARATION = new RegExp(
  `^\\s*(${MERMAID_ID})\\s*(-->|-\\.->|==>)\\s*(?:\\|\\s*(.*?)\\s*\\|\\s*)?(${MERMAID_ID})\\s*;?\\s*$`
);
const SPECUX_CLICK_DIRECTIVE = new RegExp(
  `^\\s*click\\s+(${MERMAID_ID})\\s+href\\s+"(specux:[^"]+)"(?:\\s+"[^"]*")?\\s*$`,
  "i"
);
const WORKFLOW_ROOT_CLASS = "workflowRoot";
const LEGACY_ROOT_CLASS = "workflow-root-node";
const MERMAID_ROOT_GROUP_CLASS = "root";
export const WORKFLOW_NODE_SHAPES = Object.freeze([
  { value: "rectangle", label: "Rectangle" },
  { value: "stadium", label: "Stadium" },
  { value: "double-circle", label: "Double circle" }
]);
const WORKFLOW_NODE_SHAPE_VALUES = new Set(
  WORKFLOW_NODE_SHAPES.map(({ value }) => value)
);
export const WORKFLOW_EDGE_TYPES = Object.freeze([
  { value: "arrow", label: "Solid arrow" },
  { value: "dotted-arrow", label: "Dotted/dashed arrow" },
  { value: "thick-arrow", label: "Thick arrow" }
]);
const WORKFLOW_EDGE_SYNTAX = new Map([
  ["arrow", "-->"],
  ["dotted-arrow", "-.->"],
  ["thick-arrow", "==>"]
]);
const WORKFLOW_EDGE_TYPE_BY_SYNTAX = new Map(
  [...WORKFLOW_EDGE_SYNTAX].map(([type, syntax]) => [syntax, type])
);
const CLASS_DEFINITION = new RegExp(
  `^\\s*classDef\\s+(${MERMAID_ID})\\b.*$`,
  "i"
);
const LEGACY_ROOT_CLASS_DIRECTIVE = new RegExp(
  `^\\s*class\\s+(${MERMAID_ID})\\s+${LEGACY_ROOT_CLASS}\\s*;?\\s*$`,
  "i"
);
const ROOT_CLASS_DEFINITION =
  "classDef workflowRoot stroke-width:2.5px;";
const RECOGNIZED_CLICK_DIRECTIVE = /^\s*click\b.*\bspecux:/i;
const SUPPORTED_ID = new RegExp(`^${MERMAID_ID}$`);

/** Parses the supported Mermaid flowchart subset without discarding its raw lines. */
export function parseWorkflowGraph(source) {
  const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
  const trailingNewline = source.endsWith("\n");
  const lines = source.split(/\r?\n/);
  if (trailingNewline) lines.pop();
  const headerIndex = lines.findIndex((line) => FLOWCHART_HEADER.test(line));
  if (headerIndex < 0) {
    return unsupportedGraph(source, "Only Mermaid flowcharts can be edited in the graph view.");
  }

  const context = {
    nodes: [],
    edges: [],
    items: [],
    nodeById: new Map(),
    directiveNodeIds: new Set(),
    nextEdgeId: 1
  };
  for (const [lineIndex, line] of lines.entries()) {
    if (lineIndex <= headerIndex) {
      if (lineIndex === headerIndex) context.items.push({ type: "header", value: line });
      continue;
    }
    const reason = parseWorkflowBodyLine(line, lineIndex + 1, context);
    if (reason) return unsupportedGraph(source, reason);
  }

  const direction = lines[headerIndex].match(FLOWCHART_HEADER)[1].toUpperCase();
  return {
    editable: true,
    source,
    direction,
    originalDirection: direction,
    prefix: lines.slice(0, headerIndex),
    items: context.items,
    nodes: context.nodes,
    edges: context.edges,
    lineEnding,
    trailingNewline
  };
}

/** Parses one source line from the supported flowchart body. */
function parseWorkflowBodyLine(line, lineNumber, context) {
  if (!line.trim() || /^\s*%%/.test(line)) {
    context.items.push({ type: "raw", value: line });
    return null;
  }
  const classDefinitionMatch = line.match(CLASS_DEFINITION);
  if (classDefinitionMatch) {
    context.items.push({
      type: "classDef",
      className: classDefinitionMatch[1],
      value: line
    });
    return null;
  }
  const legacyRootClassMatch = line.match(LEGACY_ROOT_CLASS_DIRECTIVE);
  if (legacyRootClassMatch) {
    context.items.push({
      type: "legacy-class",
      nodeId: legacyRootClassMatch[1],
      value: line
    });
    return null;
  }
  if (/^\s*click\b/i.test(line)) {
    return parseWorkflowClickLine(line, lineNumber, context);
  }
  const edgeMatch = line.match(EDGE_DECLARATION);
  if (edgeMatch) return parseWorkflowEdgeLine(line, edgeMatch, context);
  const doubleCircleMatch = line.match(DOUBLE_CIRCLE_NODE_DECLARATION);
  if (doubleCircleMatch) {
    return parseWorkflowNodeLine(line, doubleCircleMatch, context, "double-circle");
  }
  const stadiumMatch = line.match(STADIUM_NODE_DECLARATION);
  if (stadiumMatch) {
    return parseWorkflowNodeLine(line, stadiumMatch, context, "stadium");
  }
  const nodeMatch = line.match(NODE_DECLARATION);
  if (nodeMatch) return parseWorkflowNodeLine(line, nodeMatch, context);
  const bareNodeMatch = line.match(BARE_NODE);
  if (bareNodeMatch) return parseWorkflowBareNodeLine(line, bareNodeMatch, context);
  return `Unsupported Mermaid flowchart syntax on line ${lineNumber}.`;
}

/** Parses a supported SpecUX click directive. */
function parseWorkflowClickLine(line, lineNumber, context) {
  const directive = line.match(SPECUX_CLICK_DIRECTIVE);
  if (!directive || !RECOGNIZED_CLICK_DIRECTIVE.test(line)) {
    return `Unsupported Mermaid click directive on line ${lineNumber}.`;
  }
  const nodeId = directive[1];
  if (context.directiveNodeIds.has(nodeId)) {
    return `Workflow node "${nodeId}" has more than one click directive.`;
  }
  context.directiveNodeIds.add(nodeId);
  context.items.push({ type: "directive", nodeId, value: line });
  return null;
}

/** Adds one supported directed edge to the parsed graph. */
function parseWorkflowEdgeLine(line, match, context) {
  const sourceNode = ensureWorkflowNode(context, match[1]);
  const type = WORKFLOW_EDGE_TYPE_BY_SYNTAX.get(match[2]);
  const targetNode = ensureWorkflowNode(context, match[4]);
  const label = match[3] ?? "";
  const edge = {
    id: `edge-${context.nextEdgeId++}`,
    source: sourceNode.id,
    target: targetNode.id,
    label,
    type,
    originalSource: sourceNode.id,
    originalTarget: targetNode.id,
    originalLabel: label,
    originalType: type,
    originalIndent: line.match(/^\s*/)[0],
    originalLine: line
  };
  context.edges.push(edge);
  context.items.push({ type: "edge", edge });
  return null;
}

/** Adds one quoted node declaration to the parsed graph. */
function parseWorkflowNodeLine(line, match, context, shape = "rectangle") {
  const node = ensureWorkflowNode(context, match[1]);
  if (node.declared) return `Workflow node "${node.id}" has multiple declarations.`;
  node.label = decodeMermaidText(match[2]);
  node.className = match[3] || null;
  node.shape = shape;
  recordWorkflowNodeDeclaration(node, line);
  context.items.push({ type: "node", node });
  return null;
}

/** Adds one bare Mermaid node declaration to the parsed graph. */
function parseWorkflowBareNodeLine(line, match, context) {
  const node = ensureWorkflowNode(context, match[1]);
  if (node.declared) return `Workflow node "${node.id}" has multiple declarations.`;
  node.label = node.id;
  node.className = match[2] || null;
  recordWorkflowNodeDeclaration(node, line);
  context.items.push({ type: "node", node });
  return null;
}

/** Stores the original text needed to preserve an unchanged node declaration. */
function recordWorkflowNodeDeclaration(node, line) {
  node.declared = true;
  node.originalLine = line;
  node.originalLabel = node.label;
  node.originalClassName = node.className || null;
  node.originalShape = node.shape;
  node.originalIndent = line.match(/^\s*/)[0];
}

/** Returns the existing node or creates an implicit flowchart endpoint. */
function ensureWorkflowNode(context, id) {
  let node = context.nodeById.get(id);
  if (node) return node;
  node = {
    id,
    label: id,
    declared: false,
    originalLine: null,
    originalLabel: null,
    className: null,
    originalClassName: null,
    shape: "rectangle",
    originalShape: null,
    originalIndent: ""
  };
  context.nodes.push(node);
  context.nodeById.set(id, node);
  return node;
}

/** Serializes a supported graph model back to its Mermaid source representation. */
export function serializeWorkflowGraph(graph) {
  if (!graph.editable) throw new Error("This workflow cannot be edited in the graph view.");
  const body = graph.items.map((item) => serializeGraphItem(item, graph));
  const source = [...graph.prefix, ...body]
    .join(graph.lineEnding);
  return graph.trailingNewline ? `${source}${graph.lineEnding}` : source;
}

/** Synchronizes the Mermaid root-node class with the first source-order node. */
export function syncWorkflowRootClass(graph) {
  if (!graph.editable) throw new Error("This workflow cannot be edited in the graph view.");
  const rootNode = graph.nodes[0];
  let changed = graph.nodes.some((node) =>
    synchronizeWorkflowNodeRootClass(node, rootNode)
  );
  const originalItemCount = graph.items.length;
  graph.items = graph.items.filter((item) => {
    return item.type !== "legacy-class";
  });
  changed = graph.items.length !== originalItemCount || changed;
  const nonNamespacedRootDefinitions = graph.items.filter((item) =>
    item.type === "classDef" &&
    item.className.toLowerCase() === MERMAID_ROOT_GROUP_CLASS
  );
  if (nonNamespacedRootDefinitions.length) {
    for (const item of nonNamespacedRootDefinitions) {
      item.className = WORKFLOW_ROOT_CLASS;
      item.value = item.value.replace(
        /^(\s*classDef\s+)root\b/i,
        `$1${WORKFLOW_ROOT_CLASS}`
      );
    }
    changed = true;
  }
  const classDefinitions = graph.items.filter((item) =>
    item.type === "classDef" &&
    item.className.toLowerCase() === WORKFLOW_ROOT_CLASS.toLowerCase()
  );
  const duplicateDefinitions = classDefinitions.slice(1);
  if (duplicateDefinitions.length) {
    graph.items = graph.items.filter((item) => !duplicateDefinitions.includes(item));
    changed = true;
  }
  if (rootNode && !classDefinitions.length) {
    const directiveIndex = graph.items.findIndex((item) => item.type === "directive");
    const index = directiveIndex < 0 ? graph.items.length : directiveIndex;
    graph.items.splice(index, 0, {
      type: "classDef",
      className: WORKFLOW_ROOT_CLASS,
      value: `${rootNode.originalIndent || ""}${ROOT_CLASS_DEFINITION}`
    });
    changed = true;
  }
  return changed;
}

/** Keeps the root class on only the first source-order node. */
function synchronizeWorkflowNodeRootClass(node, rootNode) {
  if (node === rootNode) {
    if (node.className === WORKFLOW_ROOT_CLASS) return false;
    node.className = WORKFLOW_ROOT_CLASS;
    return true;
  }
  if ([WORKFLOW_ROOT_CLASS, LEGACY_ROOT_CLASS, MERMAID_ROOT_GROUP_CLASS]
    .includes(node.className)) {
    node.className = null;
    return true;
  }
  return false;
}

/** Adds a node with a unique, source-compatible ID to the graph model. */
export function addWorkflowNode(graph, label = "New step") {
  const id = createUniqueWorkflowNodeId(graph, label);
  const node = {
    id,
    label,
    declared: true,
    originalLine: null,
    originalLabel: null,
    className: null,
    originalClassName: null,
    originalIndent: ""
  };
  graph.nodes.push(node);
  const itemIndex = graph.items.findIndex((item) =>
    ["directive", "classDef", "legacy-class"].includes(item.type)
  );
  graph.items.splice(itemIndex < 0 ? graph.items.length : itemIndex, 0, {
    type: "node",
    node
  });
  return node;
}

/** Renames a node and rekeys its edges and target directive using a label-derived ID. */
export function renameWorkflowNode(graph, nodeId, label) {
  if (!graph.editable) throw new Error("This workflow cannot be edited in the graph view.");
  const node = graph.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return null;
  const nextId = createUniqueWorkflowNodeId(graph, label, nodeId);
  node.label = label;
  if (nextId === nodeId) return { node, previousId: nodeId };

  for (const edge of graph.edges) {
    if (edge.source === nodeId) edge.source = nextId;
    if (edge.target === nodeId) edge.target = nextId;
  }
  for (const item of graph.items) updateWorkflowNodeReference(item, nodeId, nextId);
  node.id = nextId;
  return { node, previousId: nodeId };
}

/** Rewrites a node ID in its Mermaid class and SpecUX link directives. */
function updateWorkflowNodeReference(item, nodeId, nextId) {
  if (item.nodeId !== nodeId) return;
  const prefix = item.type === "directive"
    ? "click"
    : item.type === "legacy-class"
      ? "class"
      : null;
  if (!prefix) return;
  item.nodeId = nextId;
  item.value = item.value.replace(
    new RegExp(`^(\\s*${prefix}\\s+)${nodeId}(?=\\s)`, "i"),
    `$1${nextId}`
  );
}

/** Removes a node and its edges and SpecUX click directive from the graph model. */
export function removeWorkflowNode(graph, nodeId) {
  const node = graph.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return false;
  graph.nodes = graph.nodes.filter((candidate) => candidate !== node);
  graph.edges = graph.edges.filter((edge) =>
    edge.source !== nodeId && edge.target !== nodeId
  );
  graph.items = graph.items.filter((item) =>
    !(item.type === "node" && item.node === node) &&
    !(item.type === "edge" &&
      (item.edge.source === nodeId || item.edge.target === nodeId)) &&
    !((item.type === "directive" || item.type === "legacy-class") &&
      item.nodeId === nodeId)
  );
  return true;
}

/** Adds a directed edge between two existing nodes. */
export function addWorkflowEdge(graph, source, target, label = "") {
  if (!graph.nodes.some((node) => node.id === source) ||
      !graph.nodes.some((node) => node.id === target)) {
    throw new Error("Workflow edges must connect existing nodes.");
  }
  const edge = {
    id: createEdgeId(graph),
    source,
    target,
    label,
    type: "arrow"
  };
  graph.edges.push(edge);
  const itemIndex = graph.items.findIndex((item) =>
    ["directive", "classDef", "legacy-class"].includes(item.type)
  );
  graph.items.splice(itemIndex < 0 ? graph.items.length : itemIndex, 0, {
    type: "edge",
    edge
  });
  return edge;
}

/** Removes one edge while keeping its endpoint nodes. */
export function removeWorkflowEdge(graph, edgeId) {
  const edge = graph.edges.find((candidate) => candidate.id === edgeId);
  if (!edge) return false;
  graph.edges = graph.edges.filter((candidate) => candidate !== edge);
  graph.items = graph.items.filter((item) => !(item.type === "edge" && item.edge === edge));
  return true;
}

/** Changes one edge to a supported Mermaid line or arrow type. */
export function setWorkflowEdgeType(graph, edgeId, type) {
  const edge = graph.edges.find((candidate) => candidate.id === edgeId);
  if (!edge) throw new Error(`Workflow edge "${edgeId}" does not exist.`);
  if (!WORKFLOW_EDGE_SYNTAX.has(type)) {
    throw new Error(`Unsupported workflow edge type "${type}".`);
  }
  if (edge.type === type) return false;
  edge.type = type;
  return true;
}

/** Replaces one node's target directive, or removes it when target is null. */
export function setWorkflowNodeTarget(graph, nodeId, target) {
  if (!graph.nodes.some((node) => node.id === nodeId)) {
    throw new Error(`Workflow node "${nodeId}" does not exist.`);
  }
  const existingIndex = graph.items.findIndex((item) =>
    item.type === "directive" && item.nodeId === nodeId
  );
  if (!target) {
    if (existingIndex >= 0) graph.items.splice(existingIndex, 1);
    return;
  }
  const directive = {
    type: "directive",
    nodeId,
    value: serializeWorkflowTargetDirective(nodeId, target)
  };
  if (existingIndex >= 0) graph.items[existingIndex] = directive;
  else {
    const firstDirective = graph.items.findIndex((item) => item.type === "directive");
    graph.items.splice(firstDirective < 0 ? graph.items.length : firstDirective, 0, directive);
  }
}

/** Changes one node to a shape supported by the graph serializer. */
export function setWorkflowNodeShape(graph, nodeId, shape) {
  const node = graph.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) throw new Error(`Workflow node "${nodeId}" does not exist.`);
  if (!WORKFLOW_NODE_SHAPE_VALUES.has(shape)) {
    throw new Error(`Unsupported workflow node shape "${shape}".`);
  }
  if (node.shape === shape) return false;
  node.shape = shape;
  return true;
}

/** Merges a dropped target only when its Screen and normalized state are compatible. */
export function mergeWorkflowTarget(existing, incoming) {
  const normalizedIncomingState = incoming.stateId || "default";
  if (!existing) {
    return {
      screenId: incoming.screenId,
      stateId: normalizedIncomingState,
      placementIds: incoming.placementId ? [incoming.placementId] : []
    };
  }
  const normalizedExistingState = existing.stateId || "default";
  if (existing.screenId !== incoming.screenId ||
      normalizedExistingState !== normalizedIncomingState) {
    throw new Error("Targets on one workflow node must use the same Screen and Screen State.");
  }
  const placementIds = [...(existing.placementIds || [])];
  if (incoming.placementId && !placementIds.includes(incoming.placementId)) {
    placementIds.push(incoming.placementId);
  }
  return {
    screenId: existing.screenId,
    stateId: normalizedExistingState,
    placementIds
  };
}

/** Removes one target placement while preserving its Screen and state target. */
export function removeWorkflowPlacementTarget(target, placementId) {
  const placementIds = (target.placementIds || [])
    .filter((candidate) => candidate !== placementId);
  return { ...target, placementIds };
}

/** Serializes a Screen/state/placement target into a Mermaid click directive. */
export function serializeWorkflowTargetDirective(nodeId, target) {
  if (!SUPPORTED_ID.test(nodeId)) throw new Error(`Invalid workflow node ID "${nodeId}".`);
  const url = new URL(`specux://screen/${encodeURIComponent(target.screenId)}/screen.yml`);
  const parameters = new URLSearchParams();
  for (const placementId of target.placementIds || []) {
    parameters.append("placement", placementId);
  }
  if (target.stateId && target.stateId !== "default") {
    parameters.set("state", target.stateId);
  }
  url.search = parameters.toString();
  return `click ${nodeId} href "${url.href}"`;
}

const workflowGraphItemSerializers = {
  header: serializeWorkflowHeader,
  node: serializeWorkflowNode,
  edge: serializeWorkflowEdge,
  classDef: (item) => item.value,
  "legacy-class": (item) => item.value,
  raw: (item) => item.value,
  directive: (item) => item.value
};

/** Builds the raw source line for an editable graph item. */
function serializeGraphItem(item, graph) {
  const serializer = workflowGraphItemSerializers[item.type];
  if (!serializer) throw new Error(`Unknown workflow graph item "${item.type}".`);
  return serializer(item, graph);
}

/** Preserves or updates the flowchart direction header. */
function serializeWorkflowHeader(item, graph) {
  return graph.direction === graph.originalDirection
    ? item.value
    : `flowchart ${graph.direction}`;
}

/** Preserves or rewrites one node declaration. */
function serializeWorkflowNode(item) {
  if (item.node.originalLine &&
      item.node.label === item.node.originalLabel &&
      item.node.className === item.node.originalClassName &&
      item.node.shape === item.node.originalShape) {
    return item.node.originalLine;
  }
  const classSuffix = item.node.className ? `:::${item.node.className}` : "";
  const label = encodeMermaidText(item.node.label);
  const declaration = item.node.shape === "double-circle"
    ? `${item.node.id}(("${label}"))`
    : item.node.shape === "stadium"
      ? `${item.node.id}("${label}")`
      : `${item.node.id}["${label}"]`;
  return `${item.node.originalIndent || ""}${declaration}${classSuffix}`;
}

/** Preserves or rewrites one directed edge declaration. */
function serializeWorkflowEdge(item) {
  const edge = item.edge;
  if (edge.originalLine && edge.source === edge.originalSource &&
      edge.target === edge.originalTarget && edge.label === edge.originalLabel &&
      edge.type === edge.originalType) {
    return edge.originalLine;
  }
  const syntax = WORKFLOW_EDGE_SYNTAX.get(edge.type);
  const label = edge.label ? `|${edge.label}| ` : " ";
  return `${edge.originalIndent || ""}${edge.source} ${syntax}${label}${edge.target}`;
}

/** Marks source that contains syntax the structured editor cannot safely rewrite. */
function unsupportedGraph(source, reason) {
  return { editable: false, source, reason };
}

/** Converts Mermaid's quoted node text into the editor's plain label. */
function decodeMermaidText(value) {
  try {
    return JSON.parse(`"${value}"`);
  } catch {
    return value.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

/** Escapes a plain label for a quoted Mermaid node declaration. */
function encodeMermaidText(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Creates a readable lowercase ID stem from a node label. */
function createNodeIdBase(label) {
  const id = String(label).toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return /^[a-z]/.test(id) ? id : `step-${id || "new"}`;
}

/** Creates a unique Mermaid ID derived from a label. */
function createUniqueWorkflowNodeId(graph, label, excludedNodeId = null) {
  const baseId = createNodeIdBase(label);
  const usedIds = new Set(graph.nodes
    .filter((node) => node.id !== excludedNodeId)
    .map((node) => node.id.toLowerCase()));
  let id = baseId;
  let suffix = 2;
  while (usedIds.has(id.toLowerCase())) id = `${baseId}-${suffix++}`;
  return id;
}

/** Creates a unique internal edge ID. */
function createEdgeId(graph) {
  let index = graph.edges.length + 1;
  let id = `edge-${index}`;
  while (graph.edges.some((edge) => edge.id === id)) id = `edge-${++index}`;
  return id;
}
