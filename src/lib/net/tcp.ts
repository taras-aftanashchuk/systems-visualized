/**
 * A small TCP model: three-way handshake, a client sending data in segments
 * with a fixed window, cumulative ACKs, loss recovery and the four-way close.
 *
 * Kept: sequence/ack arithmetic (SYN and FIN each use one sequence number),
 * cumulative ACKs, duplicate ACKs, fast retransmit after 3 duplicate ACKs,
 * retransmission timeout. Left out: congestion control, the receive window,
 * delayed ACKs, SACK and options. Sequence numbers are relative (start at 0),
 * the way Wireshark shows them; real connections start at a random number.
 */

export type Side = 'client' | 'server';
export type Flag = 'SYN' | 'ACK' | 'PSH' | 'FIN';

export interface Segment {
  id: number;
  from: Side;
  flags: Flag[];
  seq: number;
  ack?: number;
  /** Payload bytes. */
  len: number;
  sentAt: number;
  arrivesAt: number;
  lost: boolean;
  /** Why this segment was sent again, if it is a retransmission. */
  retransmit?: 'fast' | 'timeout';
  /** Duplicate ACK number, counting from 1, if this is a duplicate ACK. */
  dupAck?: number;
}

export interface TcpOptions {
  /** Bytes the client sends. */
  bytes: number;
  /** Max payload per segment. */
  mss?: number;
  /** Segments the client may have in flight. */
  window?: number;
  /** One-way delay, ms. */
  delayMs?: number;
  /** Retransmission timeout, ms. */
  rtoMs?: number;
  /** Index (0-based) of a data segment lost on its first transmission. */
  lose?: number | null;
  /** Time to put one segment on the wire (serialization delay), ms. */
  gapMs?: number;
}

export function simulateTcp(opts: TcpOptions): Segment[] {
  const { bytes, mss = 1000, window = 4, delayMs = 50, rtoMs = 300, lose = null, gapMs = 0 } = opts;
  const n = Math.ceil(bytes / mss);
  const out: Segment[] = [];
  const arrivals: Segment[] = [];
  let id = 0;

  const send = (seg: Omit<Segment, 'id' | 'arrivesAt' | 'lost'>, lost = false) => {
    const full: Segment = { ...seg, id: id++, arrivesAt: seg.sentAt + delayMs, lost };
    out.push(full);
    if (!lost) arrivals.push(full);
  };

  // Relative sequence numbers: client ISN 0, server ISN 0.
  const dataStart = 1;
  const bytesUpTo = (k: number) => Math.min(k * mss, bytes);
  const dataLen = (i: number) => bytesUpTo(i + 1) - bytesUpTo(i);

  // Client state
  let base = 0; // first unacked data segment
  let next = 0; // next new data segment to send
  let dupCount = 0;
  let rtoAt: number | null = null;
  let finSent = false;
  let lossUsed = false;
  // Server state
  let expected = 0;
  const buffered = new Set<number>();
  let serverFinSent = false;

  const sendData = (i: number, t: number, retransmit?: 'fast' | 'timeout') => {
    const lost = !retransmit && i === lose && !lossUsed;
    if (lost) lossUsed = true;
    send(
      {
        from: 'client',
        flags: ['PSH', 'ACK'],
        seq: dataStart + bytesUpTo(i),
        ack: 1,
        len: dataLen(i),
        sentAt: t,
        retransmit,
      },
      lost,
    );
  };
  const fillWindow = (t: number) => {
    // Segments of one burst leave one after another, gapMs apart.
    for (let k = 0; next < n && next < base + window; k++) sendData(next++, t + k * gapMs);
    if (rtoAt === null && base < n) rtoAt = t + rtoMs;
  };
  const sendFin = (t: number) => {
    finSent = true;
    send({ from: 'client', flags: ['FIN', 'ACK'], seq: dataStart + bytes, ack: 1, len: 0, sentAt: t });
  };

  send({ from: 'client', flags: ['SYN'], seq: 0, len: 0, sentAt: 0 });

  for (let guard = 0; guard < 10_000; guard++) {
    arrivals.sort((a, b) => a.arrivesAt - b.arrivesAt || a.id - b.id);
    const arrival = arrivals[0];
    if (rtoAt !== null && (!arrival || rtoAt < arrival.arrivesAt)) {
      // Timeout: resend the oldest unacked segment and restart the timer.
      const t: number = rtoAt;
      sendData(base, t, 'timeout');
      rtoAt = t + rtoMs;
      continue;
    }
    if (!arrival) break;
    arrivals.shift();
    const t = arrival.arrivesAt;
    const f = arrival.flags;

    if (arrival.from === 'server') {
      if (f.includes('SYN')) {
        // SYN-ACK received: complete the handshake, then start sending.
        send({ from: 'client', flags: ['ACK'], seq: 1, ack: 1, len: 0, sentAt: t });
        if (n === 0) sendFin(t + gapMs);
        else fillWindow(t + gapMs);
      } else if (f.includes('FIN')) {
        send({ from: 'client', flags: ['ACK'], seq: dataStart + bytes + 1, ack: 2, len: 0, sentAt: t });
      } else if (!finSent) {
        const ackedSegments = ackedCount(arrival.ack!);
        if (ackedSegments > base) {
          base = ackedSegments;
          dupCount = 0;
          rtoAt = base < n ? t + rtoMs : null;
          fillWindow(t);
          if (base === n) sendFin(t);
        } else if (base < n) {
          dupCount++;
          if (dupCount === 3) sendData(base, t, 'fast');
        }
      }
    } else {
      // Server side
      if (f.includes('SYN')) {
        send({ from: 'server', flags: ['SYN', 'ACK'], seq: 0, ack: 1, len: 0, sentAt: t });
      } else if (f.includes('FIN')) {
        send({ from: 'server', flags: ['ACK'], seq: 1, ack: dataStart + bytes + 1, len: 0, sentAt: t });
        if (!serverFinSent) {
          serverFinSent = true;
          send({
            from: 'server',
            flags: ['FIN', 'ACK'],
            seq: 1,
            ack: dataStart + bytes + 1,
            len: 0,
            sentAt: t + gapMs,
          });
        }
      } else if (arrival.len > 0) {
        const i = segmentIndex(arrival.seq);
        const wasInOrder = i === expected;
        if (wasInOrder) {
          expected++;
          while (buffered.delete(expected)) expected++;
        } else if (i > expected) {
          buffered.add(i);
        }
        const ack = dataStart + bytesUpTo(expected);
        const previous = [...out]
          .reverse()
          .find((s) => s.from === 'server' && s.flags.length === 1 && s.ack !== undefined);
        const isDup = !wasInOrder && previous?.ack === ack;
        const dupAck = isDup ? (previous?.dupAck ?? 0) + 1 : undefined;
        send({ from: 'server', flags: ['ACK'], seq: 1, ack, len: 0, sentAt: t, dupAck });
      }
      // The client's final handshake ACK and pure ACKs need no reply.
    }
  }

  return out.sort((a, b) => a.sentAt - b.sentAt || a.id - b.id);

  function ackedCount(ack: number): number {
    let k = 0;
    while (k < n && dataStart + bytesUpTo(k + 1) <= ack) k++;
    return k;
  }
  function segmentIndex(seq: number): number {
    return Math.round((seq - dataStart) / mss);
  }
}

/** Short label like "SYN, ACK  seq=0 ack=1" or "seq=1 len=1000". */
export function describe(s: Segment): string {
  const flags = s.flags.filter((f) => !(f === 'PSH' || (f === 'ACK' && s.len > 0)));
  const parts = [flags.join(', ')];
  if (s.flags.includes('SYN') || s.flags.includes('FIN') || s.len > 0) parts.push(`seq=${s.seq}`);
  if (s.ack !== undefined && s.flags.includes('ACK') && s.len === 0) parts.push(`ack=${s.ack}`);
  if (s.len > 0) parts.push(`len=${s.len}`);
  return parts.filter(Boolean).join(' ');
}
