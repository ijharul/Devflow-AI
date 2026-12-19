import { useEffect, useRef } from 'react';

const LEFT_NODES = [
  { x: 56, y: 120, w: 128, h: 46, tag: 'EDGE', label: 'CDN / TLS 1.3' },
  { x: 224, y: 214, w: 138, h: 48, tag: 'INGRESS', label: 'API Gateway' },
  { x: 74, y: 360, w: 124, h: 44, tag: 'AUTH', label: 'JWT · OAuth2' },
  { x: 204, y: 498, w: 144, h: 48, tag: 'CACHE', label: 'Redis Cluster' },
  { x: 64, y: 598, w: 118, h: 40, tag: 'LOG', label: 'Metrics Tap' },
];

const RIGHT_NODES = [
  { x: 1096, y: 114, w: 138, h: 46, tag: 'CORE', label: 'Order Service' },
  { x: 1244, y: 244, w: 132, h: 46, tag: 'BUILD', label: 'CI / CD Flow' },
  { x: 1084, y: 364, w: 146, h: 48, tag: 'QUEUE', label: 'Event Broker' },
  { x: 1236, y: 496, w: 140, h: 48, tag: 'DATA', label: 'Primary DB' },
  { x: 1110, y: 598, w: 124, h: 40, tag: 'DEPLOY', label: 'Container Pod' },
];

const FLOW_PATHS = [
  // Left architectural flow network
  'M 0 143 H 56',
  'M 184 143 H 204 V 238 H 224',
  'M 120 166 V 360',
  'M 198 382 H 293 V 262',
  'M 293 262 V 498',
  'M 120 404 V 598',
  'M 182 618 H 276 V 546',
  'M 362 238 H 458',
  'M 348 522 H 460',
  // Right architectural flow network
  'M 982 137 H 1096',
  'M 1234 137 H 1310 V 244',
  'M 1165 160 V 364',
  'M 1230 388 H 1310 V 290',
  'M 1157 412 V 598',
  'M 1230 388 H 1306 V 496',
  'M 1234 618 H 1306 V 544',
  'M 1376 267 H 1440',
  'M 1376 520 H 1440',
  'M 980 388 H 1084',
];

const PULSE_PATHS = [
  { d: 'M 0 143 H 56 M 184 143 H 204 V 238 H 224 M 362 238 H 458', dur: '7s', delay: '0s' },
  { d: 'M 120 166 V 360 M 198 382 H 293 V 262', dur: '8.5s', delay: '-2.2s' },
  { d: 'M 293 262 V 498 M 348 522 H 460', dur: '6.8s', delay: '-4.1s' },
  { d: 'M 982 137 H 1096 M 1234 137 H 1310 V 244 M 1376 267 H 1440', dur: '7.6s', delay: '-1.4s' },
  { d: 'M 980 388 H 1084 M 1157 412 V 598 M 1234 618 H 1306 V 544', dur: '8.2s', delay: '-3.6s' },
  { d: 'M 1165 160 V 364 M 1230 388 H 1306 V 496 M 1376 520 H 1440', dur: '9s', delay: '-5.5s' },
];

const JUNCTIONS = [
  { cx: 204, cy: 143 },
  { cx: 204, cy: 238 },
  { cx: 293, cy: 382 },
  { cx: 276, cy: 618 },
  { cx: 1310, cy: 137 },
  { cx: 1310, cy: 388 },
  { cx: 1306, cy: 618 },
];

const COORDS = [
  { x: 26, y: 84, text: '01 / TOPOLOGY' },
  { x: 26, y: 696, text: 'REV 4.2 · 1:1' },
  { x: 1304, y: 84, text: 'SYS · SPEC' },
  { x: 1294, y: 696, text: 'SVG / CI / DB' },
];

function SchematicNode({ x, y, w, h, tag, label }) {
  return (
    <g className="bp-node">
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="7"
        className="bp-node-box"
      />
      <rect
        x={x}
        y={y}
        width="3.5"
        height={h}
        rx="1.75"
        className="bp-node-bar"
      />
      <text x={x + 13} y={y + 16} className="bp-node-tag">
        {tag}
      </text>
      <text x={x + 13} y={y + 33} className="bp-node-label">
        {label}
      </text>
      <circle cx={x + w - 12} cy={y + 13} r="2.75" className="bp-node-dot" />
    </g>
  );
}

export default function AuthBackdrop() {
  const layerRef = useRef(null);

  useEffect(() => {
    const el = layerRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return undefined;

    let rafId = null;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      el.style.setProperty('--bp-px', `${currentX.toFixed(2)}px`);
      el.style.setProperty('--bp-py', `${currentY.toFixed(2)}px`);
      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const handleMove = (e) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      targetX = nx * -16;
      targetY = ny * -12;
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="auth-backdrop" aria-hidden="true" ref={layerRef}>
      {/* Dual-scale precision drafting grid */}
      <div className="bp-grid" />

      {/* Subtle architectural scan band */}
      <div className="bp-sweep" />

      {/* Animated schematic blueprint diagram flanking the centered card */}
      <svg
        className="bp-svg"
        viewBox="0 0 1440 720"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Corner drafting crosshairs */}
        <g className="bp-crosshair">
          <path d="M 32 56 H 52 M 42 46 V 66" />
          <path d="M 1388 56 H 1408 M 1398 46 V 66" />
          <path d="M 32 664 H 52 M 42 654 V 674" />
          <path d="M 1388 664 H 1408 M 1398 654 V 674" />
        </g>

        {/* Subtle circular drafting arcs orbiting behind the card edges */}
        <circle cx="720" cy="360" r="295" className="bp-orbit bp-orbit-outer" />
        <circle cx="720" cy="360" r="245" className="bp-orbit bp-orbit-inner" />

        {/* Base wireframe connectors */}
        <g className="bp-paths">
          {FLOW_PATHS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {/* Animated traveling signal pulses */}
        <g className="bp-pulses">
          {PULSE_PATHS.map((p, i) => (
            <path
              key={i}
              d={p.d}
              style={{
                animationDuration: p.dur,
                animationDelay: p.delay,
              }}
            />
          ))}
        </g>

        {/* Connector junction dots */}
        <g className="bp-junctions">
          {JUNCTIONS.map((j, i) => (
            <circle key={i} cx={j.cx} cy={j.cy} r="3.5" />
          ))}
        </g>

        {/* Schematic service nodes (left + right flanks) */}
        {[...LEFT_NODES, ...RIGHT_NODES].map((node) => (
          <SchematicNode key={`${node.tag}-${node.x}`} {...node} />
        ))}

        {/* Blueprint corner index labels */}
        {COORDS.map((c) => (
          <text key={c.text} x={c.x} y={c.y} className="bp-coord">
            {c.text}
          </text>
        ))}
      </svg>

      {/* Soft center radial fade so the form card remains crisp and effortless to read */}
      <div className="bp-vignette" />
    </div>
  );
}
