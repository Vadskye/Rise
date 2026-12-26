import { setHandleEverything } from '@src/character_sheet/current_character_sheet';
import { handleEverything } from '@src/character_sheet/sheet_worker';

// Mirror monster_ui/server/creature_builder.ts: avoid relying on lazy CJS require()
// in current_character_sheet.ts under Vitest's module runner.
setHandleEverything(handleEverything);
