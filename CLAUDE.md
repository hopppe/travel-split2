# CLAUDE.md

EquiSplit 2.x is the React Native app in `mobile/` plus the API in `server/`. Start with `README.md`, then `mobile/README.md` (architecture, money rules, motion rules) and `server/README.md`. Expo-specific rules: `mobile/AGENTS.md`.

The Swift app (`travel split/`, `EquiSplit.xcodeproj/`, `functions/`) is retired; its notes are in `docs/legacy-swift/`.

Before calling a change done: `cd mobile && npm test && npx tsc --noEmit`, and `cd server && npm test` for server changes.
