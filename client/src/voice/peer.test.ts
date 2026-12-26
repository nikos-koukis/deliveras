import { describe, expect, it } from 'vitest';
import { tidySdp } from './peer.ts';

describe('the text of a handshake', () => {
  it('asks for silence to cost nothing, once', () => {
    const line = 'a=fmtp:111 minptime=10;useinbandfec=1';
    expect(tidySdp(line)).toBe(`${line};usedtx=1`);
    expect(tidySdp(tidySdp(line))).toBe(`${line};usedtx=1`);
  });

  it('does not tell the address behind the relay', () => {
    const relayed =
      'a=candidate:1 1 udp 41885439 198.51.100.7 5000 typ relay raddr 203.0.113.9 rport 61234 generation 0';
    expect(tidySdp(relayed)).toBe(
      'a=candidate:1 1 udp 41885439 198.51.100.7 5000 typ relay raddr 0.0.0.0 rport 0 generation 0',
    );
  });
});
