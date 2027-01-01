import { parentPort } from 'node:worker_threads';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { runSnapshotCell } from './cell_runner';
import type { SnapshotCellJob } from './types';

function isSerializedDicePool(value: Record<string, unknown>): boolean {
  return (
    Array.isArray(value.dice) &&
    typeof value.flatModifier === 'number' &&
    typeof value.maximized === 'boolean' &&
    typeof value.multiplier === 'number' &&
    typeof value.weak === 'boolean'
  );
}

function rehydrateDicePools<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (
    value instanceof Set ||
    value instanceof Map ||
    value instanceof Date ||
    value instanceof RegExp
  ) {
    return value;
  }
  if (value instanceof DicePool) {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = rehydrateDicePools(value[i]);
    }
    return value;
  }
  const obj = value as Record<string, unknown>;
  if (isSerializedDicePool(obj)) {
    return new DicePool(
      obj.dice as { size: number }[],
      obj.flatModifier as number,
      obj.maximized as boolean,
      obj.multiplier as number,
      obj.weak as boolean,
    ) as unknown as T;
  }
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    obj[key] = rehydrateDicePools(obj[key]);
  }
  return value;
}

interface WorkerRequest {
  index: number;
  job: SnapshotCellJob;
}

if (parentPort) {
  const port = parentPort;
  port.on('message', (msg: WorkerRequest | { shutdown: true }) => {
    if ('shutdown' in msg) {
      port.close();
      return;
    }
    try {
      const hydratedJob = rehydrateDicePools(msg.job);
      const result = runSnapshotCell(hydratedJob);
      port.postMessage({ index: msg.index, result });
    } catch (err) {
      const message = err instanceof Error ? (err.stack ?? err.message) : String(err);
      port.postMessage({ index: msg.index, error: message });
    }
  });
}
