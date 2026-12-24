import { url } from './url';

/** Every explainer on the site, in menu order. Used by the header and the home page. */
export interface Topic {
  title: string;
  /** Page path without the base, e.g. "kafka". */
  path: string;
  blurb: string;
  tags: string[];
}

export const TOPICS: readonly Topic[] = [
  {
    title: 'Rate limiting',
    path: 'rate-limiter',
    blurb: 'Token bucket, fixed window, sliding log and sliding counter. Fire bursts at each and see who gets a 429.',
    tags: ['token bucket', 'sliding window', '429'],
  },
  {
    title: 'Load balancing',
    path: 'load-balancing',
    blurb:
      'Round robin, least connections and power of two choices. Make one server slow and see who notices, then watch latency explode near 100% busy.',
    tags: ['least connections', 'p99', 'queueing'],
  },
  {
    title: 'Kafka',
    path: 'kafka',
    blurb:
      'Partitions, keys, offsets and consumer groups. Add consumers and watch the group rebalance and the lag drain.',
    tags: ['partitions', 'consumer groups', 'lag'],
  },
  {
    title: 'RabbitMQ',
    path: 'rabbitmq',
    blurb: 'Exchanges, bindings and routing keys. Publish a message and follow it to every queue it lands in.',
    tags: ['direct', 'fanout', 'topic', 'prefetch'],
  },
  {
    title: 'Networking',
    path: 'networking',
    blurb: 'The OSI and TCP/IP layers, headers inside headers, and a TCP connection that loses a packet and recovers.',
    tags: ['OSI', 'TCP/IP', 'handshake', 'retransmit'],
  },
];

export const topicUrl = (t: Topic) => url(t.path);
