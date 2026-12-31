// Latido de engine (012 T002, §15.4): uno al arrancar, después uno por período, y nada después de stop.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HEARTBEAT_INTERVAL_MS, startHeartbeat, systemRepeatingTimer } from '@engine-host/heartbeat';

import { ManualTimer } from '../../support/message-channel.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('startHeartbeat', () => {
  it('beats once at start and once per tick until stopped', () => {
    const timer = new ManualTimer();
    let beats = 0;
    const heartbeat = startHeartbeat(timer.timer, () => {
      beats += 1;
    });
    timer.tick();
    heartbeat.stop();
    timer.tick();

    expect(beats).toBe(2);
    expect(timer.period).toBe(HEARTBEAT_INTERVAL_MS);
  });
});

describe('systemRepeatingTimer', () => {
  it('calls the tick every period and never after cancel', () => {
    vi.useFakeTimers();
    let ticks = 0;
    const handle = systemRepeatingTimer(HEARTBEAT_INTERVAL_MS, () => {
      ticks += 1;
    });
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 3);
    handle.cancel();
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 3);

    expect(ticks).toBe(3);
  });
});
