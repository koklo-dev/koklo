# Reference screens

This folder holds one capture per mockup board: the reference that the coding agent and CI compare with the built
screen. Tickets cite boards by name (`FinIdee`, `FinTicketsSprint`…). Board names stay as they are in the mockups.

- File names: `<Board>.<variant>.png`, with variants `light`, `dark` and `phone`.
- `index.json` maps each board to its module, its tickets and the demo state that reproduces it
  (`pnpm seed --state …`).
- Captures are exported from the mockups and added in sprint 0 (KO-014), then kept up to date when a board changes.

A changed capture is an interface decision: the pull request that changes it says so in its description.
