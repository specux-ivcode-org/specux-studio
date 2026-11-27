const ROUTE_CLEARANCE = 14;
const ROUTE_STUB_LENGTH = 4;
const ROUTE_CORNER_RADIUS = 7;
const ROUTE_TURN_COST = 18;
const ROUTE_PORT_CHANGE_COST = 80;
const ROUTE_CROSSING_COST = 240;
const ROUTE_OVERLAP_COST = 900;
const ROUTE_LANE_SPACING = 28;
const ROUTE_EPSILON = 0.01;

const ROUTE_SIDES = [
  { name: "top", x: 0, y: -1 },
  { name: "right", x: 1, y: 0 },
  { name: "bottom", x: 0, y: 1 },
  { name: "left", x: -1, y: 0 }
];

/** Recalculates workflow routes while preferring the previous connection ports. */
export function routeWorkflowEdges(edges, boundsById, previousRoutes = []) {
  const nodeBounds = [...boundsById.entries()]
    .map(([id, bounds]) => [id, normalizeBounds(bounds)])
    .filter((entry) => entry[1]);
  const obstacles = nodeBounds.map(([id, bounds]) => ({
    id,
    ...inflateBounds(bounds, ROUTE_CLEARANCE)
  }));
  const visibilityPoints = getVisibilityPoints(obstacles, edges.length);
  const routed = [];

  return edges.map((edge, index) => {
    const previousRoute = previousRoutes[index];
    const sourceBounds = boundsById.get(edge.source);
    const targetBounds = boundsById.get(edge.target);
    const normalizedSourceBounds = normalizeBounds(sourceBounds);
    const normalizedTargetBounds = normalizeBounds(targetBounds);
    if (!normalizedSourceBounds || !normalizedTargetBounds) {
      throw new Error(`Cannot route workflow edge ${edge.source} -> ${edge.target}: node bounds are missing.`);
    }

    if (canReusePreviousRoute(
      previousRoute,
      edge,
      normalizedSourceBounds,
      normalizedTargetBounds,
      obstacles,
      routed
    )) {
      const reusedRoute = {
        ...previousRoute,
        edge,
        sourceBounds: normalizedSourceBounds,
        targetBounds: normalizedTargetBounds
      };
      routed.push(reusedRoute);
      return reusedRoute;
    }

    const sourcePorts = getNodePorts(edge.source, edge, edges, sourceBounds);
    const targetPorts = getNodePorts(edge.target, edge, edges, targetBounds);
    const graph = buildVisibilityGraph(
      [
        ...visibilityPoints,
        ...sourcePorts.map((port) => port.stub),
        ...targetPorts.map((port) => port.stub)
      ],
      obstacles,
      routed,
      edge
    );
    let bestRoute = null;

    for (const sourcePort of sourcePorts) {
      for (const targetPort of targetPorts) {
        const path = findShortestPath(
          graph,
          graph.indexByKey.get(getPointKey(sourcePort.stub)),
          graph.indexByKey.get(getPointKey(targetPort.stub))
        );
        if (!path) continue;

        const points = compactPoints([
          sourcePort.point,
          ...path.points,
          targetPort.point
        ]);
        const score = path.cost + getDirectionPenalty(sourcePort, targetPort.point) +
          getDirectionPenalty(targetPort, sourcePort.point) +
          getPortChangeCost(sourcePort, previousRoute, "sourceSide") +
          getPortChangeCost(targetPort, previousRoute, "targetSide");
        if (!bestRoute || score < bestRoute.score) {
          bestRoute = {
            edge,
            points,
            score,
            sourceSide: sourcePort.normal.name,
            targetSide: targetPort.normal.name
          };
        }
      }
    }

    if (!bestRoute) {
      throw new Error(`Cannot find a collision-free route for workflow edge ${edge.source} -> ${edge.target}.`);
    }

    routed.push(bestRoute);
    return {
      points: bestRoute.points,
      pathData: createRoundedPathData(bestRoute.points),
      sourceSide: bestRoute.sourceSide,
      targetSide: bestRoute.targetSide,
      edge,
      sourceBounds: normalizedSourceBounds,
      targetBounds: normalizedTargetBounds
    };
  });
}

/** Keeps unchanged endpoints on their current route unless it becomes invalid. */
function canReusePreviousRoute(
  previousRoute,
  edge,
  sourceBounds,
  targetBounds,
  obstacles,
  routed
) {
  if (!previousRoute?.points || !previousRoute.edge ||
      previousRoute.edge.source !== edge.source ||
      previousRoute.edge.target !== edge.target ||
      !sameBounds(previousRoute.sourceBounds, sourceBounds) ||
      !sameBounds(previousRoute.targetBounds, targetBounds)) {
    return false;
  }

  const routeObstacles = obstacles.filter(({ id }) =>
    id !== edge.source && id !== edge.target
  );
  const segments = getSegments(previousRoute.points);
  if (!segments.length || segments.some(({ start, end }) =>
    segmentBlocked(start, end, routeObstacles)
  )) {
    return false;
  }
  return segments.every(({ start, end }) =>
    getRouteCollisionCost(start, end, routed, edge) === 0
  );
}

/** Compares node rectangles without considering derived center objects. */
function sameBounds(first, second) {
  return first && second &&
    first.left === second.left &&
    first.right === second.right &&
    first.top === second.top &&
    first.bottom === second.bottom;
}

/** Applies hysteresis so small node movements do not flip an edge's ports. */
function getPortChangeCost(port, previousRoute, sideKey) {
  return previousRoute?.[sideKey] && previousRoute[sideKey] !== port.normal.name
    ? ROUTE_PORT_CHANGE_COST
    : 0;
}

/** Normalizes an SVG node rectangle and its center. */
function normalizeBounds(bounds) {
  if (!bounds || ![bounds.left, bounds.right, bounds.top, bounds.bottom].every(Number.isFinite)) {
    return null;
  }
  return {
    left: bounds.left,
    right: bounds.right,
    top: bounds.top,
    bottom: bounds.bottom,
    center: bounds.center || {
      x: (bounds.left + bounds.right) / 2,
      y: (bounds.top + bounds.bottom) / 2
    }
  };
}

/** Expands a node rectangle to keep routed strokes clear of its border. */
function inflateBounds(bounds, clearance) {
  return {
    left: bounds.left - clearance,
    right: bounds.right + clearance,
    top: bounds.top - clearance,
    bottom: bounds.bottom + clearance
  };
}

/** Builds visibility-graph corners and progressively wider outside lanes. */
function getVisibilityPoints(obstacles, edgeCount) {
  const points = [];
  const addRectangleCorners = (left, right, top, bottom) => {
    points.push(
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom }
    );
  };
  for (const obstacle of obstacles) {
    addRectangleCorners(obstacle.left, obstacle.right, obstacle.top, obstacle.bottom);
  }

  const bounds = obstacles.reduce((extent, obstacle) => ({
    left: Math.min(extent.left, obstacle.left),
    right: Math.max(extent.right, obstacle.right),
    top: Math.min(extent.top, obstacle.top),
    bottom: Math.max(extent.bottom, obstacle.bottom)
  }), {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity
  });
  const laneCount = Math.min(Math.max(2, edgeCount), 4);
  for (let lane = 1; lane <= laneCount; lane += 1) {
    const offset = lane * ROUTE_LANE_SPACING;
    addRectangleCorners(
      bounds.left - offset,
      bounds.right + offset,
      bounds.top - offset,
      bounds.bottom + offset
    );
  }
  return deduplicatePoints(points);
}

/** Returns offset connection ports and outward routing stubs for one node. */
function getNodePorts(nodeId, edge, edges, rawBounds) {
  const bounds = normalizeBounds(rawBounds);
  const incidentEdges = edges.filter((candidate) =>
    candidate.source === nodeId || candidate.target === nodeId
  );
  const slot = Math.max(0, incidentEdges.indexOf(edge));
  const maxDimension = Math.min(bounds.right - bounds.left, bounds.bottom - bounds.top);
  const spacing = Math.min(10, maxDimension / Math.max(2, incidentEdges.length + 1));
  const offset = (slot - (incidentEdges.length - 1) / 2) * spacing;

  return ROUTE_SIDES.map((side) => {
    const point = {
      x: (bounds.left + bounds.right) / 2 + (side.y === 0 ? 0 : offset),
      y: (bounds.top + bounds.bottom) / 2 + (side.x === 0 ? 0 : offset)
    };
    if (side.name === "top") point.y = bounds.top;
    if (side.name === "right") point.x = bounds.right;
    if (side.name === "bottom") point.y = bounds.bottom;
    if (side.name === "left") point.x = bounds.left;
    return {
      point,
      stub: {
        x: point.x + side.x * (ROUTE_CLEARANCE + ROUTE_STUB_LENGTH),
        y: point.y + side.y * (ROUTE_CLEARANCE + ROUTE_STUB_LENGTH)
      },
      normal: side
    };
  });
}

/** Connects visible axis-aligned points into a graph for orthogonal routing. */
function buildVisibilityGraph(points, obstacles, routed, edge) {
  const vertices = getGridPoints(points, obstacles);
  const indexByKey = new Map(vertices.map((point, index) => [getPointKey(point), index]));
  const adjacency = vertices.map(() => []);
  connectAdjacentGridPoints(
    getCoordinateGroups(vertices, "y"),
    "x",
    obstacles,
    routed,
    edge,
    adjacency
  );
  connectAdjacentGridPoints(
    getCoordinateGroups(vertices, "x"),
    "y",
    obstacles,
    routed,
    edge,
    adjacency
  );
  return { points: vertices, indexByKey, adjacency };
}

/** Creates the orthogonal coordinate grid outside all expanded node bounds. */
function getGridPoints(points, obstacles) {
  const xValues = new Map();
  const yValues = new Map();
  const explicitPoints = new Set(points.map(getPointKey));
  points.forEach((point) => {
    xValues.set(formatCoordinate(point.x), point.x);
    yValues.set(formatCoordinate(point.y), point.y);
  });
  const gridPoints = [];
  for (const x of xValues.values()) {
    for (const y of yValues.values()) {
      const point = { x, y };
      if (explicitPoints.has(getPointKey(point)) || !pointBlocked(point, obstacles)) {
        gridPoints.push(point);
      }
    }
  }
  return deduplicatePoints(gridPoints);
}

/** Groups points by one shared coordinate for axis-aligned graph connections. */
function getCoordinateGroups(points, sharedCoordinate) {
  const groups = new Map();
  points.forEach((point, index) => {
    const key = formatCoordinate(point[sharedCoordinate]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ point, index });
  });
  return groups;
}

/** Connects consecutive visible grid points and scores existing route conflicts. */
function connectAdjacentGridPoints(groups, coordinate, obstacles, routed, edge, adjacency) {
  for (const group of groups.values()) {
    group.sort((first, second) => first.point[coordinate] - second.point[coordinate]);
    for (let index = 1; index < group.length; index += 1) {
      const first = group[index - 1];
      const second = group[index];
      if (segmentBlocked(first.point, second.point, obstacles)) continue;
      const collisionCost = getRouteCollisionCost(
        first.point,
        second.point,
        routed,
        edge
      );
      const direction = coordinate === "x" ? 1 : 2;
      const connection = {
        point: second.index,
        direction,
        cost: getManhattanDistance(first.point, second.point) + collisionCost,
        points: [first.point, second.point]
      };
      adjacency[first.index].push(connection);
      adjacency[second.index].push({
        ...connection,
        point: first.index,
        points: [second.point, first.point]
      });
    }
  }
}

/** Finds a shortest orthogonal path with turn and existing-edge penalties. */
function findShortestPath(graph, start, goal) {
  if (start === undefined || goal === undefined) return null;
  const distances = new Array(graph.points.length * 3).fill(Infinity);
  const previous = new Array(graph.points.length * 3).fill(-1);
  const previousConnections = new Array(graph.points.length * 3).fill(null);
  const queue = [];
  const startState = start * 3;
  distances[startState] = 0;
  pushPriorityQueue(queue, {
    state: startState,
    cost: 0,
    priority: getManhattanDistance(graph.points[start], graph.points[goal])
  });

  let finalState = -1;
  while (queue.length) {
    const current = popPriorityQueue(queue);
    if (current.cost > distances[current.state] + ROUTE_EPSILON) continue;
    const pointIndex = Math.floor(current.state / 3);
    if (pointIndex === goal) {
      finalState = current.state;
      break;
    }
    expandRouteState(
      current,
      pointIndex,
      graph,
      goal,
      distances,
      previous,
      previousConnections,
      queue
    );
  }
  if (finalState < 0) return null;

  const reversedParts = [];
  for (let state = finalState; state >= 0; state = previous[state]) {
    if (state === startState) {
      reversedParts.push([graph.points[start]]);
      break;
    }
    reversedParts.push(previousConnections[state].points.slice(1));
  }
  return {
    points: reversedParts.reverse().flat(),
    cost: distances[finalState]
  };
}

/** Expands one A* state and queues any cheaper neighboring states. */
function expandRouteState(
  current, pointIndex, graph, goal, distances, previous, previousConnections, queue
) {
  const previousDirection = current.state % 3;
  for (const connection of graph.adjacency[pointIndex]) {
    const turnCost = previousDirection && previousDirection !== connection.direction
      ? ROUTE_TURN_COST
      : 0;
    const nextState = connection.point * 3 + connection.direction;
    const nextCost = current.cost + connection.cost + turnCost;
    if (nextCost >= distances[nextState]) continue;
    distances[nextState] = nextCost;
    previous[nextState] = current.state;
    previousConnections[nextState] = connection;
    pushPriorityQueue(queue, {
      state: nextState,
      cost: nextCost,
      priority: nextCost + getManhattanDistance(
        graph.points[connection.point],
        graph.points[goal]
      )
    });
  }
}

/** Favors ports facing toward the opposing node. */
function getDirectionPenalty(port, destination) {
  const vector = normalizeVector({
    x: destination.x - port.point.x,
    y: destination.y - port.point.y
  });
  return Math.max(0, 1 - port.normal.x * vector.x - port.normal.y * vector.y) * 20;
}

/** Adds penalties for crossings or overlaps with routes already selected. */
function getRouteCollisionCost(start, end, routed, edge) {
  let cost = 0;
  for (const previous of routed) {
    const previousSegments = getSegments(previous.points);
    previousSegments.forEach((segment, index) => {
      if (isSharedNodeStub(edge, previous.edge, index, previousSegments.length)) return;
      cost += getSegmentIntersectionCost(start, end, segment.start, segment.end);
    });
  }
  return cost;
}

/** Ignores unavoidable short overlaps at shared endpoint nodes. */
function isSharedNodeStub(edge, previousEdge, segmentIndex, segmentCount) {
  return (edge.source === previousEdge.source && segmentIndex === 0) ||
    (edge.source === previousEdge.target && segmentIndex === segmentCount - 1) ||
    (edge.target === previousEdge.target && segmentIndex === segmentCount - 1) ||
    (edge.target === previousEdge.source && segmentIndex === 0);
}

/** Converts a point list into consecutive line segments. */
function getSegments(points) {
  return points.slice(1).map((end, index) => ({ start: points[index], end }));
}

/** Returns the cost of a crossing or collinear overlap between two segments. */
function getSegmentIntersectionCost(firstStart, firstEnd, secondStart, secondEnd) {
  const firstHorizontal = sameCoordinate(firstStart.y, firstEnd.y);
  const secondHorizontal = sameCoordinate(secondStart.y, secondEnd.y);
  if (firstHorizontal === secondHorizontal) {
    return getCollinearOverlapCost(
      firstStart,
      firstEnd,
      secondStart,
      secondEnd,
      firstHorizontal
    );
  }
  return getPerpendicularIntersectionCost(
    firstStart,
    firstEnd,
    secondStart,
    secondEnd,
    firstHorizontal
  );
}

/** Returns the cost of overlapping aligned segments. */
function getCollinearOverlapCost(firstStart, firstEnd, secondStart, secondEnd, horizontal) {
  const aligned = horizontal
    ? sameCoordinate(firstStart.y, secondStart.y)
    : sameCoordinate(firstStart.x, secondStart.x);
  if (!aligned) return 0;
  const firstRange = horizontal
    ? [firstStart.x, firstEnd.x]
    : [firstStart.y, firstEnd.y];
  const secondRange = horizontal
    ? [secondStart.x, secondEnd.x]
    : [secondStart.y, secondEnd.y];
  const overlap = Math.min(Math.max(...firstRange), Math.max(...secondRange)) -
    Math.max(Math.min(...firstRange), Math.min(...secondRange));
  return overlap > ROUTE_EPSILON ? ROUTE_OVERLAP_COST + overlap * 2 : 0;
}

/** Returns the cost of a crossing between perpendicular segments. */
function getPerpendicularIntersectionCost(firstStart, firstEnd, secondStart, secondEnd, firstHorizontal) {
  const horizontalStart = firstHorizontal ? firstStart : secondStart;
  const horizontalEnd = firstHorizontal ? firstEnd : secondEnd;
  const verticalStart = firstHorizontal ? secondStart : firstStart;
  const verticalEnd = firstHorizontal ? secondEnd : firstEnd;
  const intersection = { x: verticalStart.x, y: horizontalStart.y };
  const intersects = within(intersection.x, horizontalStart.x, horizontalEnd.x) &&
    within(intersection.y, verticalStart.y, verticalEnd.y);
  if (!intersects) return 0;
  const sharedEndpoint = [firstStart, firstEnd].some((point) =>
    samePoint(point, intersection)
  ) && [secondStart, secondEnd].some((point) => samePoint(point, intersection));
  return sharedEndpoint ? 0 : ROUTE_CROSSING_COST;
}

/** Checks whether an axis-aligned segment passes through an expanded node. */
function segmentBlocked(start, end, obstacles) {
  return obstacles.some((obstacle) => {
    if (sameCoordinate(start.y, end.y)) {
      return start.y > obstacle.top + ROUTE_EPSILON &&
        start.y < obstacle.bottom - ROUTE_EPSILON &&
        Math.max(start.x, end.x) > obstacle.left + ROUTE_EPSILON &&
        Math.min(start.x, end.x) < obstacle.right - ROUTE_EPSILON;
    }
    return start.x > obstacle.left + ROUTE_EPSILON &&
      start.x < obstacle.right - ROUTE_EPSILON &&
      Math.max(start.y, end.y) > obstacle.top + ROUTE_EPSILON &&
      Math.min(start.y, end.y) < obstacle.bottom - ROUTE_EPSILON;
  });
}

/** Checks whether a route bend lies inside an expanded node. */
function pointBlocked(point, obstacles) {
  return obstacles.some((obstacle) =>
    point.x > obstacle.left + ROUTE_EPSILON &&
    point.x < obstacle.right - ROUTE_EPSILON &&
    point.y > obstacle.top + ROUTE_EPSILON &&
    point.y < obstacle.bottom - ROUTE_EPSILON
  );
}

/** Converts orthogonal route corners to a rounded SVG path string. */
function createRoundedPathData(points) {
  if (points.length < 2) return "";
  let path = `M${formatCoordinate(points[0].x)},${formatCoordinate(points[0].y)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1];
    const corner = points[index];
    const next = points[index + 1];
    const incoming = getManhattanDistance(previous, corner);
    const outgoing = getManhattanDistance(corner, next);
    const radius = Math.min(ROUTE_CORNER_RADIUS, incoming / 2, outgoing / 2);
    if (radius <= ROUTE_EPSILON) continue;
    const before = moveToward(corner, previous, radius);
    const after = moveToward(corner, next, radius);
    path += `L${formatCoordinate(before.x)},${formatCoordinate(before.y)}` +
      `Q${formatCoordinate(corner.x)},${formatCoordinate(corner.y)} ` +
      `${formatCoordinate(after.x)},${formatCoordinate(after.y)}`;
  }
  const last = points[points.length - 1];
  return `${path}L${formatCoordinate(last.x)},${formatCoordinate(last.y)}`;
}

/** Moves a point a fixed distance along a segment toward another point. */
function moveToward(point, destination, distance) {
  const length = Math.hypot(destination.x - point.x, destination.y - point.y);
  if (length <= ROUTE_EPSILON) return { x: point.x, y: point.y };
  const fraction = distance / length;
  return {
    x: point.x + (destination.x - point.x) * fraction,
    y: point.y + (destination.y - point.y) * fraction
  };
}

/** Deduplicates coordinates while preserving their first-seen ordering. */
function deduplicatePoints(points) {
  const seen = new Set();
  return points.filter((point) => {
    const key = getPointKey(point);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Removes repeated points from a route. */
function compactPoints(points) {
  const compact = [];
  for (const point of points) {
    if (compact.length && samePoint(point, compact[compact.length - 1])) continue;
    while (compact.length > 1 &&
        isForwardCollinear(compact[compact.length - 2], compact[compact.length - 1], point)) {
      compact.pop();
    }
    compact.push(point);
  }
  return compact;
}

/** Identifies a collinear point that can be removed without reversing direction. */
function isForwardCollinear(first, middle, last) {
  if (sameCoordinate(first.x, middle.x) && sameCoordinate(middle.x, last.x)) {
    return (middle.y - first.y) * (last.y - middle.y) >= -ROUTE_EPSILON;
  }
  if (sameCoordinate(first.y, middle.y) && sameCoordinate(middle.y, last.y)) {
    return (middle.x - first.x) * (last.x - middle.x) >= -ROUTE_EPSILON;
  }
  return false;
}

/** Normalizes a direction vector to unit length. */
function normalizeVector(vector) {
  const length = Math.hypot(vector.x, vector.y);
  return length > ROUTE_EPSILON
    ? { x: vector.x / length, y: vector.y / length }
    : { x: 0, y: 0 };
}

/** Returns the Manhattan distance between two points. */
function getManhattanDistance(first, second) {
  return Math.abs(first.x - second.x) + Math.abs(first.y - second.y);
}

/** Checks whether a value lies within an inclusive interval. */
function within(value, first, second) {
  return value >= Math.min(first, second) - ROUTE_EPSILON &&
    value <= Math.max(first, second) + ROUTE_EPSILON;
}

/** Compares floating-point coordinates within routing tolerance. */
function sameCoordinate(first, second) {
  return Math.abs(first - second) <= ROUTE_EPSILON;
}

/** Compares two points within routing tolerance. */
function samePoint(first, second) {
  return sameCoordinate(first.x, second.x) && sameCoordinate(first.y, second.y);
}

/** Produces a stable key for an SVG coordinate pair. */
function getPointKey(point) {
  return `${formatCoordinate(point.x)}:${formatCoordinate(point.y)}`;
}

/** Formats SVG coordinates to two decimals while avoiding negative zero. */
function formatCoordinate(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** Inserts a route state into the binary min-heap. */
function pushPriorityQueue(queue, item) {
  let index = queue.length;
  queue.push(item);
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (queue[parent].priority <= item.priority) break;
    queue[index] = queue[parent];
    index = parent;
  }
  queue[index] = item;
}

/** Removes the lowest-priority route state from the binary min-heap. */
function popPriorityQueue(queue) {
  const first = queue[0];
  const last = queue.pop();
  if (queue.length) {
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= queue.length) break;
      const child = right < queue.length &&
        queue[right].priority < queue[left].priority ? right : left;
      if (queue[child].priority >= last.priority) break;
      queue[index] = queue[child];
      index = child;
    }
    queue[index] = last;
  }
  return first;
}
