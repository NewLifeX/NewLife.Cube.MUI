import { describe, expect, it } from 'vitest';
import { createRequestGate } from '@/utils/requestGate';

describe('createRequestGate', () => {
  it('输入变化立即作废旧请求，新请求才是最新', () => {
    const gate = createRequestGate();
    const old = gate.next();
    expect(gate.isCurrent(old)).toBe(true);

    gate.invalidate();
    expect(gate.isCurrent(old)).toBe(false);

    const next = gate.next();
    expect(gate.isCurrent(old)).toBe(false);
    expect(gate.isCurrent(next)).toBe(true);
  });

  it('后发请求使先发请求失效', () => {
    const gate = createRequestGate();
    const first = gate.next();
    const second = gate.next();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(second)).toBe(true);
  });
});
