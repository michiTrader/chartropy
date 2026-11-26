import {readRecording} from './recording.mjs';

// A snapshot starts a stream. A delta replaces the current bar or appends new bars.
// Each packet is applied atomically and only if it follows the last accepted sequence.
export class LiveRecording {
  apply(packet) {
    const {type, sequence, recording, candles, events, layers, trades, indicatorReadouts} = packet ?? {};
    if (!Number.isSafeInteger(sequence) || sequence < 0) throw new Error('Secuencia inválida.');
    if (this.sequence !== undefined && sequence <= this.sequence) return false;
    if (type === 'snapshot') return this.accept(sequence, recording);
    if (!this.raw || this.needsSnapshot || sequence !== this.sequence + 1) {
      this.needsSnapshot = true;
      return false;
    }
    if (type !== 'delta' || !Array.isArray(candles) || !this.raw.candles?.length || !candles.length) {
      throw new Error('Actualización de velas inválida.');
    }
    const first = candles[0]?.time;
    const latest = this.raw.candles.at(-1).time;
    if (!Number.isSafeInteger(first) || first < latest) throw new Error('La actualización intenta cambiar velas cerradas.');
    return this.accept(sequence, {...this.raw,
      candles: [...this.raw.candles.slice(0, first === latest ? -1 : undefined), ...candles],
      events: events ?? this.raw.events, layers: layers ?? this.raw.layers, trades: trades ?? this.raw.trades,
      indicatorReadouts: indicatorReadouts ?? this.raw.indicatorReadouts});
  }

  accept(sequence, raw) {
    const validated = readRecording(raw);
    this.sequence = sequence;
    this.raw = raw;
    this.recording = validated;
    this.needsSnapshot = false;
    return true;
  }
}

// The host serves SSE packets and sends a fresh snapshot on each connection.
export function connectLive(url, {onRecording, onStatus, withCredentials = false, retry = 1000} = {}) {
  let source;
  let timer;
  let closed = false;
  function reconnect(status) {
    source.close();
    onStatus?.(status);
    if (!closed) timer = setTimeout(open, retry);
  }
  function open() {
    const session = new LiveRecording();
    source = new EventSource(url, {withCredentials});
    const current = source;
    const active = () => !closed && source === current && current.readyState !== EventSource.CLOSED;
    current.onopen = () => { if (active()) onStatus?.('connected'); };
    current.onerror = () => { if (!closed && source === current) reconnect('disconnected'); };
    current.onmessage = ({data}) => {
      if (!active()) return;
      let applied;
      try {
        applied = session.apply(JSON.parse(data));
      } catch {
        reconnect('invalid-packet');
        return;
      }
      if (applied) onRecording?.(session.recording, session.sequence);
      else if (session.needsSnapshot) reconnect('resync');
    };
  }
  open();
  return () => { closed = true; clearTimeout(timer); source.close(); };
}
