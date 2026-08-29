# v2 maintenance boundary

`v2` contains two applications built from one shared UI and card runtime.

## Applications

- `sillage/` is the stable grid canvas. Its positions and sizes use integer grid units. It must not expose background-media editing, freeform alignment, or editable background dimensions.
- `calque/` is the extended freeform canvas. It may expose background media, fractional positioning, alignment, and later layer features.

Application capabilities are declared in each entry page through `window.FLIGHT_CANVAS_CONFIG.features`. New application-specific behavior must be guarded by a capability or isolated adapter; do not infer it from incidental DOM structure.

## Shared code

- `shared/shell.html` and `shared/shell.css`: common menu and workspace UI.
- `shared/runtime.js`: current compatibility runtime. Keep grid and freeform branches explicit until canvas adapters are extracted.
- `card/`: card metadata and future shared card modules.
- `assets/`: shared static resources.

Cards and common menu behavior remain shared. Sillage must not receive Calque-only controls merely because their markup lives in the shared shell.

## Persistence

The v2 IndexedDB database is isolated from v1. Sillage and Calque use different project keys. Do not merge those keys: Calque can store fractional/freeform layout that is invalid for Sillage.

Project files can still be imported explicitly. Sillage normalizes imported layout into a non-overlapping integer grid.

## Verification

After changing `shared/`, verify both `/v2/sillage/` and `/v2/calque/`. For Sillage, minimally check selection, background deselection, grid dragging, map activation, fit-to-window, stack behavior, and static export.
