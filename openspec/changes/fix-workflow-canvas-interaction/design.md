## Context

The workflow editor's `.workflow-diagram svg` is styled to fill its viewport, and its interaction code maps pointer coordinates through the SVG screen transform. Mermaid also places an inline `max-width` on rendered SVG output. Because inline styles outrank the editor's stylesheet, a one-node graph can remain capped at its intrinsic width (observed at 168px) while its height fills a 1080px canvas. The SVG hit-test and coordinate surface then disagree with the apparent workspace.

## Goals / Non-Goals

**Goals:**
- Make the SVG viewport cover the visible workflow diagram in Split and Diagram modes.
- Keep camera initialization and pointer-to-diagram coordinate mapping consistent with the measured viewport.
- Ensure newly placed nodes and connection gestures can use any point in the visible diagram.
- Preserve Mermaid rendering, source serialization, existing zoom/pan behavior, and the persisted workflow format.

**Non-Goals:**
- Replace Mermaid or redesign workflow editing interactions.
- Change workflow node layout or persist manually arranged positions.
- Alter Screen preview sizing or unrelated editor canvases.

## Decisions

### Normalize Mermaid's SVG sizing after rendering

Remove or override Mermaid's intrinsic inline `max-width` when a rendered SVG is installed in the editable workflow diagram. The diagram's own sizing rules should control both width and height so the SVG viewport and pointer surface match the full canvas. Apply the same normalization on each editable workflow render, not only on first creation.

**Alternative considered:** Add a stronger stylesheet declaration. Rejected because author `!important` rules are brittle against generated inline styles and do not make the intended SVG sizing contract explicit at the render boundary.

### Initialize the camera only from a measurable diagram viewport

When the workflow camera is first initialized or reset, use the actual nonzero diagram dimensions and the freshly rendered SVG viewBox. Avoid caching a camera derived while its panel is hidden or before layout. Keep the current user camera during ordinary rerenders, but reset and initialize it when opening a different workflow.

**Alternative considered:** Refit the camera after every Mermaid rerender. Rejected because source edits would unexpectedly discard the user's pan and zoom.

### Keep pointer interactions bound to the expanded SVG surface

Retain the existing SVG `getScreenCTM()` coordinate conversion and event handling, but validate that the normalized SVG's client rectangle covers the diagram viewport before enabling placement or edge gestures. Exclude the selection-box connection handles from the diagram's capture-phase pan and node-placement gestures. These handles sit outside Mermaid's node groups, so treating them as empty canvas prevents their own edge-gesture handlers from receiving pointer-down.

### Recalculate edge routes during node movement

On each drag update, route every editable workflow edge from the current node rectangles. Use an orthogonal visibility graph around expanded node bounds, penalize crossings and overlaps with routes already selected for the same update, and round the resulting corners. Do not retain, interpolate, or deform the previous Mermaid path: its waypoints describe obsolete positions. Keep the Mermaid edge elements and styling, update their path data and hit targets, and reposition labels from the new paths.
Leave Mermaid's initial layout paths intact until a node is moved; if a later render reapplies transient node positions, recalculate routes from those positions.

**Alternative considered:** Preserve or deform Mermaid's initial path commands as the nodes move. Rejected because stale waypoints can create long diagonals and overlapping routes. Recomputing only the moved edge was also rejected because it can collide with unchanged edges.

## Risks / Trade-offs

- **A diagram rendered while hidden may still report zero dimensions** → Defer initial camera setup until the diagram has a measurable viewport and retry when the editor mode changes to a visible state.
- **Changing SVG dimensions could disturb Mermaid's intrinsic aspect ratio** → Preserve its viewBox and default aspect-ratio behavior; change only the constraining maximum width and viewport sizing.
- **Camera resets could become surprising** → Reset only when opening another workflow or explicitly resetting the camera; preserve it across graph rerenders.
- **Repeated route searches may add work during pointer movement** → Keep the visibility graph bounded to node corners and a small set of outside lanes; verify the drag interaction remains responsive with representative graphs.
- **Multiple edges may compete for the same corridor** → Include earlier edge routes in the current update as crossing and overlap costs, with regression coverage for avoiding node bounds and synchronizing hit targets.

## Migration Plan

No persisted data migration is needed. Normalize each rendered editable workflow SVG at runtime. Existing Mermaid source and transient node positions remain unchanged.

## Open Questions

None.
