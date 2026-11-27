# SpecUX

The SpecUX Standard.

The `schema/` directory contains the SpecUX artifact schemas and authoring guidance. Other project documentation lives in `doc/`. Browser code lives in `frontend/`, server and CLI code in `backend/`, and YAML/validation code shared by both in `shared/`. The editor's sample SpecUX project remains in `specux/`. Run `npm install` once, then `npm start` to launch the local editor at `http://127.0.0.1:3000/`.

## Install

Install the CLI package and the SpecUX context and action skills from the <copilot-ref kind="repo" target-id="https://github.com/specux-ivcode-org/specux-studio" label="specux-ivcode-org/specux-studio" /> repository:

```sh
npm install --save-dev git+https://github.com/specux-ivcode-org/specux-studio.git#main
npx skills add https://github.com/specux-ivcode-org/specux-studio/tree/main/skills --skill specux --skill specux-apply --skill specux-design --skill specux-plan
```

Both commands install project-locally: npm records the CLI dependency in the current project's `package.json`, and the skill installer adds the general SpecUX context skill plus separate Design, Plan, and Apply skills to the current project for your detected coding agent. To install only selected skills, list their names after `--skill`. For GitHub Copilot, they are installed under `.agents/skills/`. The commands use the repository's `main` branch; this lets different projects use different SpecUX versions. Run the CLI with `npx specux <command>`.

See [Editor Requirements](doc/editor.md) for the current editor behavior and prototype status.

See the [Manual Regression Tests](manual-regression-tests/README.md) for browser-based regression checks.

See the [CLI documentation](doc/cli.md) for the commands and AI-assisted project workflow.

Run an isolated canvas workbench with `npm run screen-canvas` or `npm run workflow-canvas`. Each command prints its dedicated local URL. The Screen workbench Preset selector contains Screen, Material, and Workflow; each preset applies its corresponding initial view defaults and demo data: Screen mode with a demo Screen, Material-file mode with a demo Material at `(0,0)` and Move/Rotate disabled with Positive scale selected, or Workflow mode with a demo Screen on the Screen canvas, 6px selection padding, and Move, Rotate, and resize mode disabled. These presets do not disable tester controls or canvas editing, and their settings can be adjusted in the workbench. The separate Workflow workbench retains its Mermaid fixtures. Edit `frontend/examples/canvas-workbench-fixtures.mjs` to add or change local fixtures. The Screen workbench includes Select, Drag to select, Pan, X/Y and transform scaling, zoom, and grid, plus a fixed-size “Drag” box for creating Button placements; configurable X/Y sizes determine the dashed drop outline and placed dimensions, and created placements remain selectable and movable. Blur unselected placements is enabled by default only in the Workflow preset and is off by default in Screen and Material; selected placements and their ancestor/descendant content remain clear while unrelated branches blur. It also supports creating, renaming, reordering, hiding/showing, and deleting layers, assigning placements to layers, ordering placements within a layer, and grouping or ungrouping placements. Expand a group in the placement tree to inspect its children; workbench edits remain in memory and do not use project persistence.
