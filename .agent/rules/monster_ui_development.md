---
trigger: model_decision
description: Guidelines and documentation for developing and debugging the Rise Monster Creator UI app, its React frontend, Express backend, and interaction with the game engine.
---

# Rise Monster Creator UI Development

Local web app for monster creation: [monster_ui](../../typescript/monster_ui/).

- **Frontend (`src/`)**: React + Vite (`main.tsx`, `App.tsx`, `App.less`).
- **Backend (`server/`)**: Express API (`index.ts`), validation (`validate.ts`), codegen (`codegen.ts`).
- **Database (source of truth)**: [monsters_from_ui.json](../../typescript/monster_ui/monsters_from_ui.json).
- **Generated output**: [monsters_from_ui.ts](../../typescript/src/monsters/individual_monsters/monsters_from_ui.ts), imported by [grimoire.ts](../../typescript/src/monsters/grimoire.ts) (never edit directly; hook-protected).
- **Commands** (from `typescript/monster_ui/`): `npm.cmd run dev` (Vite `:5173` + API `:3001`), `npm.cmd run test` (unit/integration/Puppeteer tests), `npm.cmd run monster_ts` (regenerate `monsters_from_ui.ts`).
- **API**: `GET /api/reference`, `POST /api/preview`, `POST /api/save`.
- **Adding a property**: update `src/types/monster.ts` → `MonsterForm.tsx` → `server/validate.ts` → `server/codegen.ts` (keep shared mapping helpers DRY between `validate.ts` and `codegen.ts`).
- **Folders**: Stored as `folder` on `MonsterData`/`MonsterGroupData` plus explicit empty folders in `DatabaseData.folders`; sidebar unions both. Renaming updates all members; deleting unsets member `folder` fields.
