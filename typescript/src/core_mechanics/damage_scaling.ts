import { DicePool } from './dice_pool';
import type { PowerScaling } from './power_scaling';

export interface ExcessRankScaling {
  dicePerRank?: DicePool;
  flatDamagePerRank?: number;
}

export class DamageScaling {
  constructor(
    public readonly baseDice: DicePool,
    public readonly powerScalings: PowerScaling[],
    public readonly excessRankScaling?: ExcessRankScaling,
  ) {}

  scaledPool(
    power: number,
    excessRank: number = 0,
    excessRankScaling: ExcessRankScaling | undefined = this.excessRankScaling,
  ): DicePool {
    let pool = this.baseDice;
    if (excessRank > 0 && excessRankScaling) {
      if (excessRankScaling.dicePerRank) {
        for (let i = 0; i < excessRank; i++) {
          pool = pool.addDice(excessRankScaling.dicePerRank.dice);
        }
      }
      if (excessRankScaling.flatDamagePerRank) {
        pool = pool.addModifier(excessRank * excessRankScaling.flatDamagePerRank);
      }
    }
    return pool.calcScaledPool(this.powerScalings, power);
  }

  static dr(rank: number): DamageScaling {
    switch (rank) {
      case 0:
        return new DamageScaling(DicePool.d4(), [{ powerPerDice: 0, powerPerPlus1Modifier: 2 }], {
          flatDamagePerRank: 1,
        });
      case 1:
        return new DamageScaling(DicePool.d6(), [{ powerPerDice: 0, powerPerPlus1Modifier: 2 }], {
          flatDamagePerRank: 2,
        });
      case 2:
        return new DamageScaling(DicePool.d10(), [{ powerPerDice: 0, powerPerPlus1Modifier: 2 }], {
          dicePerRank: DicePool.d6(),
        });
      case 3:
        return new DamageScaling(DicePool.d8(), [{ powerPerDice: 0, powerPerPlus1Modifier: 1 }], {
          dicePerRank: DicePool.d6(),
        });
      case 4:
        return new DamageScaling(
          DicePool.xdy(2, 6),
          [{ powerPerDice: 0, powerPerPlus1Modifier: 1 }],
          { dicePerRank: DicePool.xdy(2, 6) },
        );
      case 5:
        return new DamageScaling(
          DicePool.d6(),
          [{ dice: DicePool.d6(), powerPerDice: 2, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(2, 6) },
        );
      case 6:
        return new DamageScaling(
          DicePool.xdy(3, 6),
          [{ dice: DicePool.d6(), powerPerDice: 2, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(2, 6) },
        );
      case 7:
        return new DamageScaling(
          DicePool.xdy(3, 8),
          [{ dice: DicePool.d8(), powerPerDice: 2, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(2, 8) },
        );
      case 8:
        return new DamageScaling(
          DicePool.xdy(3, 10),
          [{ dice: DicePool.d10(), powerPerDice: 2, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(2, 10) },
        );
      case 9:
        return new DamageScaling(
          DicePool.xdy(6, 6),
          [{ dice: DicePool.d6(), powerPerDice: 1, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(4, 6) },
        );
      case 10:
        return new DamageScaling(
          DicePool.xdy(6, 8),
          [{ dice: DicePool.d8(), powerPerDice: 1, powerPerPlus1Modifier: 0 }],
          { dicePerRank: DicePool.xdy(4, 8) },
        );
      default:
        throw new Error(`Unsupported DR rank: ${rank}`);
    }
  }

  static drl(rank: number): DamageScaling {
    // Low power variants (mostly flat dice, no scaling)
    switch (rank) {
      case 0:
        return new DamageScaling(DicePool.d6(), [], { flatDamagePerRank: 2 });
      case 1:
        return new DamageScaling(DicePool.d10(), [], { flatDamagePerRank: 3 });
      case 2:
        return new DamageScaling(DicePool.d8().addDice([{ size: 6 }]), [], {
          dicePerRank: DicePool.d8(),
        });
      case 3:
        return new DamageScaling(DicePool.xdy(3, 8), [], { dicePerRank: DicePool.d8() });
      case 4:
        return new DamageScaling(DicePool.xdy(5, 6), [], { dicePerRank: DicePool.xdy(2, 6) });
      case 5:
        return new DamageScaling(DicePool.xdy(7, 6), [], { dicePerRank: DicePool.xdy(3, 6) });
      case 6:
        return new DamageScaling(DicePool.xdy(6, 10), [], { dicePerRank: DicePool.xdy(3, 10) });
      case 7:
        return new DamageScaling(DicePool.xdy(9, 10), [], { dicePerRank: DicePool.xdy(4, 10) });
      case 8:
        return new DamageScaling(DicePool.xdy(12, 10), [], { dicePerRank: DicePool.xdy(5, 10) });
      case 9:
        return new DamageScaling(DicePool.xdy(17, 10), [], { dicePerRank: DicePool.xdy(6, 10) });
      case 10:
        return new DamageScaling(DicePool.xdy(22, 10), [], { dicePerRank: DicePool.xdy(8, 10) });
      default:
        throw new Error(`Unsupported DRL rank: ${rank}`);
    }
  }
}
