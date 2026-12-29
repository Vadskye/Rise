import { stockCharacterToBuildSpec } from '@src/builds/creature_to_build_spec';
import { BuildArchetypeChoice } from '@src/builds/build_spec_types';
import { StockCharacters } from '@src/character_sheet/stock_characters';

if (require.main === module) {
  const stock = new StockCharacters();
  stock.addAllCharacters();

  const archetypes: BuildArchetypeChoice[] = [
    {
      archetype: 'PrimalWarrior',
      rank: 4,
    },
    {
      archetype: 'BattleforgedResilience',
      rank: 4,
    },
    {
      archetype: 'OutlandSavage',
      rank: 3,
    },
  ];

  const buildSpec = stockCharacterToBuildSpec(stock, 'Barbarian 11', { archetypes });

  console.log('buildSpec', JSON.stringify(buildSpec));
}
