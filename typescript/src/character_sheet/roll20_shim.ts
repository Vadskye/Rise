import type { Attrs, EventInfo } from './sheet_worker';
import { getCurrentCharacterSheet } from '@src/character_sheet/current_character_sheet';
import { Unsubscriber } from '@src/character_sheet/events/signal';
import type { RepeatingSectionName } from '@src/character_sheet/repeating_section/repeating_section';

export function on(listenString: string, callback: (eventInfo: EventInfo) => void): Unsubscriber {
  return getCurrentCharacterSheet().on(listenString, callback);
}

export function getAttrs(getVariables: string[], callback: (attrs: Attrs) => void): void {
  getCurrentCharacterSheet().getAttrs(getVariables, callback);
}

export function setAttrs(attrs: Attrs): void {
  getCurrentCharacterSheet().setProperties(attrs);
}

export function getSectionIDs(
  sectionPrefix: string,
  callback: (repeatingSectionIds: string[]) => void,
): void {
  return getCurrentCharacterSheet().getSectionIDs(sectionPrefix as RepeatingSectionName, callback);
}

export function randomInteger(_max: number): number {
  // TODO: realistic implementation
  return 4;
}

export function generateRowID(): string {
  return getCurrentCharacterSheet().generateRowId();
}

export function removeRepeatingRow(_rowKey: string): void {
  // TODO: realistic implementation
}

export default {
  on,
  getAttrs,
  setAttrs,
  getSectionIDs,
  generateRowID,
  randomInteger,
  removeRepeatingRow,
};
