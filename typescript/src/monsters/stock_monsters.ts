import { Creature } from '@src/character_sheet/creature';
import {
  createCharacterSheet,
  getCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { runInBatch } from '@src/character_sheet/events/signal';
import type { RiseMonsterRole } from '@src/character_sheet/rise_data';
import { addStockBrutes } from './stock_monsters/brute';
import { addStockLeaders } from './stock_monsters/leader';
import { addStockSkirmishers } from './stock_monsters/skirmisher';
import { addStockSnipers } from './stock_monsters/sniper';
import { addStockWarriors } from './stock_monsters/warrior';

export type StockMonsterInitializer = (creature: Creature) => void;

export interface StockMonsterMetadata {
  role: RiseMonsterRole;
  level: number;
  elite: boolean;
}

export const STOCK_MONSTER_ROLES: readonly RiseMonsterRole[] = [
  'brute',
  'leader',
  'skirmisher',
  'sniper',
  'warrior',
];

export function formatStockMonsterName(
  role: RiseMonsterRole,
  level: number,
  elite: boolean,
): string {
  const roleTitle = role.charAt(0).toUpperCase() + role.slice(1);
  return elite ? `Stock Elite ${roleTitle} ${level}` : `Stock ${roleTitle} ${level}`;
}

/**
 * Isolated registry of synthetic level 1-21 benchmark monsters across all 5 roles
 * (normal and elite). Kept separate from `Grimoire` so these monsters never enter
 * generated LaTeX rulebooks or authored-monster audits.
 */
export class StockMonsters {
  private monsters: Record<string, Creature>;
  private pending: Record<string, StockMonsterInitializer>;
  private metadata: Record<string, StockMonsterMetadata>;

  constructor() {
    this.monsters = {};
    this.pending = {};
    this.metadata = {};
  }

  addAllMonsters(): void {
    addStockBrutes(this);
    addStockLeaders(this);
    addStockSkirmishers(this);
    addStockSnipers(this);
    addStockWarriors(this);
  }

  addMonster(
    name: string,
    initializer: StockMonsterInitializer,
    metadata: StockMonsterMetadata,
  ): void {
    if (this.monsters[name] || this.pending[name]) {
      throw new Error(`Can't add a duplicate stock monster with '${name}'.`);
    }
    this.pending[name] = initializer;
    this.metadata[name] = metadata;
  }

  getMonsterMetadata(name: string): StockMonsterMetadata | undefined {
    return this.metadata[name];
  }

  getMonsterReadOnly(name: string): Creature | null {
    if (this.monsters[name]) {
      return this.monsters[name];
    }

    const sheet = getCharacterSheet(name);
    if (sheet) {
      delete this.pending[name];
      this.monsters[name] = new Creature(sheet);
      return this.monsters[name];
    }

    const initializer = this.pending[name];
    if (!initializer) {
      return null;
    }
    delete this.pending[name];

    const newSheet = createCharacterSheet(name);
    const creature = new Creature(newSheet);
    // Cache before running the initializer so listeners and name checks see the right state.
    this.monsters[name] = creature;
    runInBatch(() => {
      newSheet.setProperties({ name });
      initializer(creature);
      newSheet.triggerRecalculation();
    });

    return creature;
  }

  getMonster(name: string): Creature | null {
    return this.getMonsterReadOnly(name)?.autoClone() ?? null;
  }

  getMonsterNames(): string[] {
    return [...Object.keys(this.monsters), ...Object.keys(this.pending)];
  }

  hasMonster(name: string): boolean {
    return this.monsters[name] !== undefined || this.pending[name] !== undefined;
  }
}
