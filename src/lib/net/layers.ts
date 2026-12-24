/**
 * The OSI reference model, the TCP/IP model the internet actually uses, and
 * what each layer adds when an HTTP request is sent over Ethernet.
 *
 * Sizes are real: IPv4 and TCP headers without options are 20 bytes each,
 * an Ethernet II header is 14 bytes plus a 4-byte frame check sequence, and a
 * frame carries at least 46 bytes of payload (shorter packets are padded).
 */

export type TcpIpLayer = 'Application' | 'Transport' | 'Internet' | 'Link';

export interface OsiLayer {
  number: number;
  name: string;
  tcpIp: TcpIpLayer;
  /** What the unit of data is called at this layer. */
  pdu: string;
  examples: string;
}

export const OSI_LAYERS: readonly OsiLayer[] = [
  { number: 7, name: 'Application', tcpIp: 'Application', pdu: 'data', examples: 'HTTP, DNS, SMTP' },
  { number: 6, name: 'Presentation', tcpIp: 'Application', pdu: 'data', examples: 'encoding, compression, TLS' },
  { number: 5, name: 'Session', tcpIp: 'Application', pdu: 'data', examples: 'sessions, reconnects' },
  { number: 4, name: 'Transport', tcpIp: 'Transport', pdu: 'segment', examples: 'TCP, UDP' },
  { number: 3, name: 'Network', tcpIp: 'Internet', pdu: 'packet', examples: 'IPv4, IPv6, ICMP' },
  { number: 2, name: 'Data link', tcpIp: 'Link', pdu: 'frame', examples: 'Ethernet, Wi-Fi' },
  { number: 1, name: 'Physical', tcpIp: 'Link', pdu: 'bits', examples: 'copper, fibre, radio' },
];

export const TCP_HEADER = 20;
export const IPV4_HEADER = 20;
export const ETHERNET_HEADER = 14;
export const ETHERNET_FCS = 4;
/** Smallest payload an Ethernet frame may carry; shorter ones are padded. */
export const ETHERNET_MIN_PAYLOAD = 46;
/** Largest payload of a standard Ethernet frame. */
export const ETHERNET_MTU = 1500;
/** Largest TCP payload that fits in one frame: MTU − IP header − TCP header. */
export const TCP_MSS = ETHERNET_MTU - IPV4_HEADER - TCP_HEADER;
/** Preamble + start-of-frame delimiter, sent before every frame on the wire. */
export const ETHERNET_PREAMBLE = 8;

export interface HeaderField {
  name: string;
  value: string;
}

export interface WrappedFrame {
  payload: number;
  segment: number;
  packet: number;
  padding: number;
  frame: number;
  /** Bytes on the wire including preamble. */
  wire: number;
}

/** Sizes after each layer wraps `payload` bytes of application data in one frame. */
export function wrap(payload: number): WrappedFrame {
  const segment = payload + TCP_HEADER;
  const packet = segment + IPV4_HEADER;
  const padding = Math.max(0, ETHERNET_MIN_PAYLOAD - packet);
  const frame = ETHERNET_HEADER + packet + padding + ETHERNET_FCS;
  return { payload, segment, packet, padding, frame, wire: frame + ETHERNET_PREAMBLE };
}

/** How a message of `bytes` is split into TCP segments of at most one MSS. */
export function segmentSizes(bytes: number, mss = TCP_MSS): number[] {
  const sizes: number[] = [];
  for (let left = bytes; left > 0; left -= mss) sizes.push(Math.min(mss, left));
  return sizes;
}

/** A small HTTP request, the running example. */
export function httpRequest(host = 'example.com', path = '/'): string {
  return `GET ${path} HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html\r\n\r\n`;
}

/** Header fields each layer adds, for the running example (documentation IP addresses). */
export function headerFields(payload: number): Record<'tcp' | 'ip' | 'ethernet', HeaderField[]> {
  const { segment, packet } = wrap(payload);
  return {
    tcp: [
      { name: 'Source port', value: '51514 (random, picked by the client)' },
      { name: 'Destination port', value: '80 (HTTP)' },
      { name: 'Sequence / ack number', value: 'position in each byte stream' },
      { name: 'Flags', value: 'PSH, ACK' },
      { name: 'Window', value: 'how much the receiver can buffer' },
      { name: 'Checksum', value: `over the ${segment}-byte segment` },
    ],
    ip: [
      { name: 'Version', value: '4' },
      { name: 'Total length', value: `${packet} bytes` },
      { name: 'TTL', value: '64 (decremented by every router)' },
      { name: 'Protocol', value: '6 (TCP)' },
      { name: 'Source address', value: '192.168.1.20' },
      { name: 'Destination address', value: '203.0.113.10' },
    ],
    ethernet: [
      { name: 'Destination MAC', value: 'your router (next hop), not the server' },
      { name: 'Source MAC', value: 'your network card' },
      { name: 'EtherType', value: '0x0800 (IPv4)' },
      { name: 'Frame check sequence', value: 'CRC-32 trailer to detect damage' },
    ],
  };
}
