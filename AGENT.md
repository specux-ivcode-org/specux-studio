# Agent instructions

## Keep schema documentation in sync

- Always check the relevant files under `schema/` when changing project file formats, validation rules, authoring conventions, or behavior documented as part of a schema.
- Update every affected schema file in the same change as the implementation, tests, and examples. Do not leave schema documentation for a follow-up.
- Use the matching schema file for the affected format, such as `schema/screen.md`, `schema/spec.md`, or `schema/workflow.md`. Update multiple schema files when a change crosses formats.
- Before finishing, verify that the documented fields, link formats, constraints, and examples agree with the code and tests.
- Treat `schema/*.md` as canonical and keep matching files under `skills/specux/references/schema/` byte-for-byte synchronized in the same change. When adding or removing schema files, update the skill's reference links in `skills/specux/SKILL.md` too.
- Do not rely on a backend schema endpoint; SpecUX artifact schema guidance is bundled with the `specux` skill. Verify the bundled copies match their canonical files before finishing.

## Keep SpecUX guidance in one skill

- Keep `skills/specux/SKILL.md` as the single installable SpecUX skill. Put focused Design, Plan, and Apply guidance in `skills/specux/references/`, not in separate skill directories.
- Update the links in `skills/specux/SKILL.md` and the installation instructions in `README.md` when changing the bundled work-mode guides.
