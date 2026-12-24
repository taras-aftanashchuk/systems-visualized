import { describe, expect, it } from 'vitest';
import { headerFields, httpRequest, segmentSizes, TCP_MSS, wrap } from './layers';
import { simulateTcp, type Segment } from './tcp';

describe('encapsulation sizes', () => {
  it('adds 20 (TCP) + 20 (IPv4) + 14 + 4 (Ethernet) bytes', () => {
    expect(wrap(100)).toMatchObject({ segment: 120, packet: 140, padding: 0, frame: 158, wire: 166 });
  });

  it('pads tiny packets up to the 64-byte minimum Ethernet frame', () => {
    const pureAck = wrap(0); // a 40-byte packet
    expect(pureAck.padding).toBe(6);
    expect(pureAck.frame).toBe(64);
  });

  it('fits 1460 bytes of TCP payload in a full 1500-byte frame payload', () => {
    expect(TCP_MSS).toBe(1460);
    expect(wrap(TCP_MSS).packet).toBe(1500);
    expect(segmentSizes(4000)).toEqual([1460, 1460, 1080]);
  });

  it('reports the IPv4 total length of the example packet', () => {
    const payload = new TextEncoder().encode(httpRequest()).length;
    const total = headerFields(payload).ip.find((f) => f.name === 'Total length')!;
    expect(total.value).toBe(`${payload + 40} bytes`);
  });
});

const client = (segs: Segment[]) => segs.filter((s) => s.from === 'client');
const server = (segs: Segment[]) => segs.filter((s) => s.from === 'server');

describe('TCP', () => {
  it('opens with SYN, SYN-ACK, ACK and the right numbers', () => {
    const [syn, synAck, ack] = simulateTcp({ bytes: 1000 });
    expect(syn).toMatchObject({ from: 'client', flags: ['SYN'], seq: 0 });
    expect(synAck).toMatchObject({ from: 'server', flags: ['SYN', 'ACK'], seq: 0, ack: 1 });
    expect(ack).toMatchObject({ from: 'client', flags: ['ACK'], seq: 1, ack: 1 });
  });

  it('numbers data by byte position and acks cumulatively', () => {
    const segs = simulateTcp({ bytes: 2500, mss: 1000 });
    expect(
      client(segs)
        .filter((s) => s.len > 0)
        .map((s) => [s.seq, s.len]),
    ).toEqual([
      [1, 1000],
      [1001, 1000],
      [2001, 500],
    ]);
    const dataAcks = server(segs).filter((s) => s.flags.length === 1);
    expect(dataAcks.map((s) => s.ack)).toEqual([1001, 2001, 2501, 2502]);
  });

  it('closes with FIN/ACK in both directions; each FIN uses one sequence number', () => {
    const segs = simulateTcp({ bytes: 1000 });
    const fin = segs.find((s) => s.from === 'client' && s.flags.includes('FIN'))!;
    const serverFin = segs.find((s) => s.from === 'server' && s.flags.includes('FIN'))!;
    expect(fin.seq).toBe(1001);
    expect(serverFin).toMatchObject({ seq: 1, ack: 1002 });
    expect(segs.at(-1)).toMatchObject({ from: 'client', flags: ['ACK'], ack: 2 });
  });

  it('recovers a lost early segment with fast retransmit after 3 duplicate ACKs', () => {
    const segs = simulateTcp({ bytes: 5000, mss: 1000, window: 4, lose: 1 });
    expect(segs.filter((s) => s.lost)).toHaveLength(1);
    expect(
      server(segs)
        .filter((s) => s.dupAck)
        .map((s) => s.dupAck),
    ).toEqual([1, 2, 3]);
    const retransmits = segs.filter((s) => s.retransmit);
    expect(retransmits).toEqual([expect.objectContaining({ seq: 1001, retransmit: 'fast' })]);
    expect(Math.max(...server(segs).map((s) => s.ack ?? 0))).toBe(5002); // all data + FIN acked
  });

  it('recovers a lost last segment by timeout (no later segments to trigger dup ACKs)', () => {
    const segs = simulateTcp({ bytes: 3000, mss: 1000, window: 4, lose: 2, rtoMs: 300 });
    const retransmit = segs.find((s) => s.retransmit)!;
    expect(retransmit.retransmit).toBe('timeout');
    // RFC 6298: the timer restarts whenever an ACK acknowledges new data,
    // so the timeout counts from the last ACK that moved the window forward.
    const lastUsefulAck = server(segs)
      .filter((s) => s.flags.length === 1 && s.arrivesAt <= retransmit.sentAt)
      .at(-1)!;
    expect(retransmit.sentAt - lastUsefulAck.arrivesAt).toBe(300);
  });

  it('never sends more than `window` unacked data segments', () => {
    for (const window of [1, 2, 3, 4]) {
      const segs = simulateTcp({ bytes: 8000, mss: 1000, window });
      const times = [...new Set(segs.map((s) => s.sentAt))];
      for (const t of times) {
        const sent = client(segs).filter((s) => s.len > 0 && s.sentAt <= t && !s.retransmit);
        const acked = Math.max(
          1,
          ...server(segs)
            .filter((s) => s.arrivesAt <= t)
            .map((s) => s.ack ?? 1),
        );
        const inFlight = sent.filter((s) => s.seq >= acked).length;
        expect(inFlight).toBeLessThanOrEqual(window);
      }
    }
  });
});
