import { StockCharacters } from '@src/character_sheet/stock_characters';
import { adaptActiveAbilityToActionSpec, buildWeaponSnapshots } from '@src/combat/ability_adapter';
import { getDefaultAttack } from '@src/combat/combat_turn';
import type { AttackActionSpec } from '@src/combat/combat_types';
import { rollDice } from '@src/combat/dice';
import cli from 'commander';

async function main({ character, level }: { character?: string; level?: number }) {
  const stock = new StockCharacters();
  stock.addAllCharacters();

  let characterNames = stock.getCharacterNames();

  if (character) {
    characterNames = characterNames.filter((name) =>
      name.toLowerCase().includes(character.toLowerCase()),
    );
  }

  console.log(`Found ${characterNames.length} stock characters matching criteria.\n`);

  for (const name of characterNames) {
    const character = stock.getCharacter(name);
    if (!character) {
      continue;
    }

    if (level !== undefined) {
      character.setProperties({ level });
    }

    console.log(`--- Character: ${name} ---`);
    console.log(`Level: ${character.level}`);
    console.log(`Mundane Power: ${character.mundane_power}`);
    console.log(`Magical Power: ${character.magical_power}`);

    const weapons = buildWeaponSnapshots(character);
    const abilities = character.getActiveAbilities();
    const parsedAttacks = abilities
      .map((a) => adaptActiveAbilityToActionSpec(a, character, weapons))
      .filter((a): a is AttackActionSpec => a !== null);

    if (parsedAttacks.length === 0) {
      const defaultAttack = getDefaultAttack(character);
      const damage = rollDice(defaultAttack.damage.toString());
      console.log(`Standard Damage (No Ability): ~${damage} (random roll)`);
    } else {
      for (const attack of parsedAttacks) {
        const diceStr = attack.damageDice.toString();
        const samples: number[] = [];
        for (let i = 0; i < 10; i++) {
          samples.push(diceStr ? rollDice(diceStr) : 0);
        }
        console.log(`Generic accuracy: ${character.accuracy}`);
        console.log(`Ability: ${attack.name}`);
        console.log(`Damage Samples: [${samples.join(', ')}]`);
        console.log(`Average: ${(samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(1)}`);
      }
    }
    console.log('');
  }
}

if (require.main === module) {
  cli
    .option('-l, --level <number>', 'Character level', (val) => parseInt(val, 10))
    .option('-c, --character <name>', 'Character name')
    .parse(process.argv);

  main({ character: cli.character, level: cli.level }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
