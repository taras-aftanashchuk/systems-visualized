import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  ETHERNET_FCS,
  ETHERNET_HEADER,
  ETHERNET_PREAMBLE,
  headerFields,
  httpRequest,
  IPV4_HEADER,
  OSI_LAYERS,
  segmentSizes,
  TCP_HEADER,
  wrap,
  type TcpIpLayer,
} from '@/lib/net/layers';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { cn } from '@/components/ui/cn';
import { VizCard } from '../PlaybackBar';

type Part = 'preamble' | 'eth' | 'ip' | 'tcp' | 'payload' | 'pad' | 'fcs';

interface Step {
  side: 'Sender' | 'Wire' | 'Receiver';
  layer: number;
  text: string;
  parts: Part[];
  fields?: 'tcp' | 'ip' | 'ethernet' | 'http';
}

const STEPS: Step[] = [
  {
    side: 'Sender',
    layer: 7,
    text: 'The browser writes an HTTP request: plain text.',
    parts: ['payload'],
    fields: 'http',
  },
  {
    side: 'Sender',
    layer: 4,
    text: 'TCP puts a 20-byte header in front: ports say which program, sequence numbers say where these bytes belong.',
    parts: ['tcp', 'payload'],
    fields: 'tcp',
  },
  {
    side: 'Sender',
    layer: 3,
    text: 'IP adds its own 20-byte header with the source and destination addresses, so routers can forward it.',
    parts: ['ip', 'tcp', 'payload'],
    fields: 'ip',
  },
  {
    side: 'Sender',
    layer: 2,
    text: 'Ethernet wraps it in a frame for the next hop: a 14-byte header and a 4-byte checksum at the end.',
    parts: ['eth', 'ip', 'tcp', 'payload', 'pad', 'fcs'],
    fields: 'ethernet',
  },
  {
    side: 'Wire',
    layer: 1,
    text: 'The network card sends the frame as bits, after an 8-byte preamble that lets the receiver lock on.',
    parts: ['preamble', 'eth', 'ip', 'tcp', 'payload', 'pad', 'fcs'],
  },
  {
    side: 'Receiver',
    layer: 2,
    text: 'The receiver checks the checksum (a damaged frame is dropped) and removes the Ethernet header and trailer.',
    parts: ['ip', 'tcp', 'payload'],
    fields: 'ethernet',
  },
  {
    side: 'Receiver',
    layer: 3,
    text: 'IP sees its own address and protocol 6, so it hands the segment to TCP.',
    parts: ['tcp', 'payload'],
    fields: 'ip',
  },
  {
    side: 'Receiver',
    layer: 4,
    text: 'TCP uses the destination port to find the web server, puts the bytes in order and acknowledges them.',
    parts: ['payload'],
    fields: 'tcp',
  },
  {
    side: 'Receiver',
    layer: 7,
    text: 'The web server reads exactly the text the browser wrote.',
    parts: ['payload'],
    fields: 'http',
  },
];

const PAYLOADS = [
  { value: 'ack', label: 'Pure ACK' },
  { value: 'get', label: 'HTTP GET' },
  { value: 'upload', label: '4,000 B upload' },
] as const;
type PayloadKind = (typeof PAYLOADS)[number]['value'];

const LAYER_STYLE: Record<TcpIpLayer | 'Physical', string> = {
  Application: 'border-cat-1 bg-cat-1/15 text-cat-1',
  Transport: 'border-cat-2 bg-cat-2/15 text-cat-2',
  Internet: 'border-cat-3 bg-cat-3/15 text-cat-3',
  Link: 'border-cat-4 bg-cat-4/15 text-cat-4',
  Physical: 'border-ink-3 bg-rule text-ink-2',
};

const PART_LAYER: Record<Part, TcpIpLayer | 'Physical'> = {
  preamble: 'Physical',
  eth: 'Link',
  fcs: 'Link',
  pad: 'Link',
  ip: 'Internet',
  tcp: 'Transport',
  payload: 'Application',
};

const encoder = new TextEncoder();

/** Step an HTTP request down the sender's stack, across the wire and up the receiver's. */
export default function Encapsulation() {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<PayloadKind>('get');

  const request = httpRequest();
  const total = kind === 'ack' ? 0 : kind === 'get' ? encoder.encode(request).length : 4000;
  const segments = segmentSizes(total);
  const payload = segments[0] ?? 0;
  const sizes = wrap(payload);
  const current = STEPS[step];
  const activeTcpIp = OSI_LAYERS.find((l) => l.number === current.layer)!.tcpIp;

  const partSize: Record<Part, number> = {
    preamble: ETHERNET_PREAMBLE,
    eth: ETHERNET_HEADER,
    ip: IPV4_HEADER,
    tcp: TCP_HEADER,
    payload,
    pad: sizes.padding,
    fcs: ETHERNET_FCS,
  };
  const partLabel: Record<Part, string> = {
    preamble: 'preamble',
    eth: 'Ethernet',
    ip: 'IP',
    tcp: 'TCP',
    payload: kind === 'ack' ? 'no data' : 'HTTP',
    pad: 'padding',
    fcs: 'FCS',
  };
  const parts = current.parts.filter((p) => partSize[p] > 0 || p === 'payload');
  const totalBytes = parts.reduce((sum, p) => sum + partSize[p], 0);

  return (
    <VizCard label="Encapsulation">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule px-5 py-4">
        <div className="flex flex-col gap-2">
          <FieldLabel>What is sent</FieldLabel>
          <SegmentedControl size="sm" label="What is sent" options={PAYLOADS} value={kind} onChange={setKind} />
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            aria-label="Previous step"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="w-14 text-center font-mono text-xs text-ink-2">
            {step + 1} / {STEPS.length}
          </span>
          <Button
            size="sm"
            variant="solid"
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            disabled={step === STEPS.length - 1}
            aria-label="Next step"
          >
            Next <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div className="grid gap-6 px-5 py-5 @2xl:grid-cols-[14rem_minmax(0,1fr)]">
        <LayerTable activeOsi={current.layer} activeTcpIp={activeTcpIp} />

        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <p className="font-mono text-xs tracking-wide text-ink-3 uppercase">
              {current.side} · layer {current.layer}
            </p>
            <p className="mt-1 leading-relaxed" aria-live="polite">
              {current.text}
            </p>
          </div>

          <div
            className="flex min-h-14 gap-1"
            role="img"
            aria-label={`${totalBytes} bytes: ${parts.map((p) => partLabel[p]).join(', ')}`}
          >
            <AnimatePresence initial={false} mode="popLayout">
              {parts.map((p) => (
                <motion.div
                  key={p}
                  layout
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.25 }}
                  className={cn(
                    'flex min-w-0 flex-col justify-center rounded-md border px-1.5 py-1 font-mono text-[10.5px] leading-tight',
                    LAYER_STYLE[PART_LAYER[p]],
                  )}
                  style={{ flexGrow: Math.max(partSize[p], 8), flexBasis: 0 }}
                >
                  <span className="truncate font-medium">{partLabel[p]}</span>
                  <span className="truncate opacity-80">{partSize[p]} B</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <p className="font-mono text-xs text-ink-2">
            {totalBytes} bytes at this layer
            {segments.length > 1 &&
              ` · TCP split ${total.toLocaleString('en-US')} B into ${segments.length} segments (${segments.join(', ')}); this is the first`}
            {sizes.padding > 0 && current.parts.includes('pad') && ` · padded to the 64-byte minimum frame`}
          </p>

          <Fields step={current} payload={payload} request={kind === 'get' ? request : null} />
        </div>
      </div>
    </VizCard>
  );
}

function LayerTable({ activeOsi, activeTcpIp }: { activeOsi: number; activeTcpIp: TcpIpLayer }) {
  const groups: { layer: TcpIpLayer; rows: number }[] = [
    { layer: 'Application', rows: 3 },
    { layer: 'Transport', rows: 1 },
    { layer: 'Internet', rows: 1 },
    { layer: 'Link', rows: 2 },
  ];
  return (
    <div className="grid grid-cols-[1fr_6.5rem] gap-1 text-xs" aria-label="OSI and TCP/IP layers">
      <p className="font-mono text-[10.5px] tracking-wide text-ink-3 uppercase">OSI</p>
      <p className="font-mono text-[10.5px] tracking-wide text-ink-3 uppercase">TCP/IP</p>
      <div className="flex flex-col gap-1">
        {OSI_LAYERS.map((l) => (
          <div
            key={l.number}
            className={cn(
              'flex h-8 items-center gap-2 rounded-md border px-2 transition-colors',
              l.number === activeOsi ? LAYER_STYLE[l.tcpIp] : 'border-rule text-ink-3',
            )}
            aria-current={l.number === activeOsi ? 'step' : undefined}
          >
            <span className="font-mono">{l.number}</span>
            <span className="truncate">{l.name}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        {groups.map((g) => (
          <div
            key={g.layer}
            className={cn(
              'flex items-center justify-center rounded-md border px-1 text-center transition-colors',
              g.layer === activeTcpIp ? LAYER_STYLE[g.layer] : 'border-rule text-ink-3',
            )}
            style={{ height: g.rows * 32 + (g.rows - 1) * 4 }}
          >
            {g.layer}
          </div>
        ))}
      </div>
    </div>
  );
}

function Fields({ step, payload, request }: { step: Step; payload: number; request: string | null }) {
  if (!step.fields) {
    return (
      <p className="font-mono text-xs break-all text-ink-3">
        10101010 10101010 10101010 10101010 10101010 10101010 10101010 10101011 · then the frame, bit by bit
      </p>
    );
  }
  if (step.fields === 'http') {
    return (
      <pre className="overflow-x-auto rounded-lg border border-rule bg-paper p-3 font-mono text-xs leading-relaxed text-ink-2">
        {request
          ? request.replaceAll('\r\n', '↵\n')
          : payload === 0
            ? '(no application data: just an acknowledgement)'
            : `${payload.toLocaleString('en-US')} bytes of file data…`}
      </pre>
    );
  }
  const fields = headerFields(payload)[step.fields];
  return (
    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border border-rule bg-paper p-3 text-xs">
      {fields.map((f) => (
        <div key={f.name} className="contents">
          <dt className="text-ink-3">{f.name}</dt>
          <dd className="font-mono text-ink-2">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
