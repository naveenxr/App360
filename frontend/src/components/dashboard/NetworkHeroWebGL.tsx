'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Activity, ShieldAlert, ArrowUpRight, Radio } from 'lucide-react';
import Button from '../ui/Button';
import { useTheme } from '../../context/ThemeContext';

interface NetworkHeroWebGLProps {
  totalAlarms: number;
  activeAlarms: number;
  openEvents: number;
  criticalCount: number;
  noiseReductionPercent: number;
  isRefreshing: boolean;
  onRefresh: () => void;
}

interface NodePt {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * Lightweight native WebGL NOC topology visualization for the Command Header.
 * Automatically pauses off-screen / hidden, respects prefers-reduced-motion,
 * and falls back cleanly to a subtle static SVG mesh if WebGL is unavailable.
 */
export const NetworkHeroWebGL: React.FC<NetworkHeroWebGLProps> = ({
  totalAlarms,
  activeAlarms,
  openEvents,
  criticalCount,
  noiseReductionPercent,
  isRefreshing,
  onRefresh,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglReady, setWebglReady] = useState(true);
  const { isDark } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const gl =
      canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' }) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) {
      setWebglReady(false);
      return;
    }

    const vertSrc = `
      attribute vec3 aPosition;
      attribute vec4 aColor;
      uniform float uPointSize;
      varying vec4 vColor;
      void main() {
        gl_Position = vec4(aPosition.xy, aPosition.z * 0.2, 1.0);
        gl_PointSize = uPointSize;
        vColor = aColor;
      }
    `;

    const fragSrc = `
      precision mediump float;
      varying vec4 vColor;
      void main() {
        gl_FragColor = vColor;
      }
    `;

    const compileShader = (type: number, source: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compileShader(gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglReady(false);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebglReady(false);
      return;
    }

    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const aPosition = gl.getAttribLocation(program, 'aPosition');
    const aColor = gl.getAttribLocation(program, 'aColor');
    const uPointSize = gl.getUniformLocation(program, 'uPointSize');

    const posBuf = gl.createBuffer();
    const colBuf = gl.createBuffer();

    const NODE_COUNT = 22;
    const nodes: NodePt[] = Array.from({ length: NODE_COUNT }, (_, idx) => ({
      x: (Math.random() * 1.8 - 0.9),
      y: (Math.random() * 1.6 - 0.8),
      z: (Math.random() * 0.6 - 0.3),
      vx: ((idx % 2 === 0 ? 1 : -1) * (0.0011 + Math.random() * 0.0014)),
      vy: ((idx % 3 === 0 ? 1 : -1) * (0.0009 + Math.random() * 0.0012)),
      vz: 0,
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(container.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(container.clientHeight * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    let isInViewport = true;
    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver((entries) => {
            isInViewport = Boolean(entries[0]?.isIntersecting);
          })
        : null;
    io?.observe(container);

    let rafId = 0;
    let lastDraw = 0;
    let particlePhase = 0;

    const accentRgb: [number, number, number] = isDark
      ? [0.655, 0.545, 0.98] // #A78BFA
      : [0.486, 0.227, 0.929]; // #7C3AED

    const renderFrame = (timestamp: number) => {
      rafId = requestAnimationFrame(renderFrame);

      if (document.hidden || !isInViewport) return;
      if (timestamp - lastDraw < 32 && lastDraw !== 0) return; // Cap ~30fps
      lastDraw = timestamp;

      if (!reducedMotion) {
        particlePhase = (particlePhase + 0.012) % 1;
        for (const n of nodes) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x > 0.96 || n.x < -0.96) n.vx *= -1;
          if (n.y > 0.88 || n.y < -0.88) n.vy *= -1;
        }
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const linePositions: number[] = [];
      const lineColors: number[] = [];
      const pulsePositions: number[] = [];
      const pulseColors: number[] = [];

      const maxDist = 0.52;
      let edgeIndex = 0;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * (isDark ? 0.34 : 0.22);
            linePositions.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z);
            lineColors.push(
              accentRgb[0],
              accentRgb[1],
              accentRgb[2],
              alpha,
              accentRgb[0],
              accentRgb[1],
              accentRgb[2],
              alpha
            );

            if (!reducedMotion && edgeIndex % 3 === 0) {
              const t = (particlePhase + edgeIndex * 0.17) % 1;
              pulsePositions.push(
                nodes[i].x + (nodes[j].x - nodes[i].x) * t,
                nodes[i].y + (nodes[j].y - nodes[i].y) * t,
                0
              );
              pulseColors.push(accentRgb[0], accentRgb[1], accentRgb[2], isDark ? 0.78 : 0.6);
            }
            edgeIndex++;
          }
        }
      }

      if (linePositions.length > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(linePositions), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(aPosition);
        gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineColors), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(aColor);
        gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, 0, 0);

        gl.drawArrays(gl.LINES, 0, linePositions.length / 3);
      }

      const nodePositions: number[] = [];
      const nodeColors: number[] = [];
      for (const n of nodes) {
        nodePositions.push(n.x, n.y, n.z);
        nodeColors.push(accentRgb[0], accentRgb[1], accentRgb[2], isDark ? 0.72 : 0.55);
      }

      gl.uniform1f(uPointSize, 5.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nodePositions), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nodeColors), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, nodes.length);

      if (pulsePositions.length > 0) {
        gl.uniform1f(uPointSize, 3.5);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pulsePositions), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pulseColors), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.POINTS, 0, pulsePositions.length / 3);
      }

      if (reducedMotion) {
        cancelAnimationFrame(rafId);
      }
    };

    window.addEventListener('resize', resize);
    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      io?.disconnect();
    };
  }, [isDark]);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-2xl glass-surface p-5 sm:p-6 animate-reveal-up"
    >
      {/* Subtle Top Accent Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background: isDark
            ? 'radial-gradient(60% 100% at 88% 20%, rgba(167, 139, 250, 0.14) 0%, rgba(23, 21, 43, 0) 70%)'
            : 'radial-gradient(60% 100% at 88% 20%, rgba(124, 58, 237, 0.08) 0%, rgba(255, 255, 255, 0) 70%)',
        }}
      />

      {/* WebGL Canvas OR Clean Static SVG Topology Fallback */}
      {webglReady ? (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-2/3 h-full opacity-80"
        />
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 400 140"
          className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-25 text-[var(--accent-primary)]"
          fill="none"
        >
          <path
            d="M40 90 L130 40 L230 78 L320 28 L380 65 M130 40 L185 112 L290 95 L320 28"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          {[
            [40, 90],
            [130, 40],
            [230, 78],
            [320, 28],
            [380, 65],
            [185, 112],
            [290, 95],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="3.5" fill="currentColor" />
          ))}
        </svg>
      )}

      {/* Operational Command Header Content */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 space-y-2">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] text-[var(--accent-soft-text)] text-xs font-semibold">
            <Radio className="w-3.5 h-3.5" />
            <span>AIOps NOC Command Center</span>
          </div>

          <h1 className="type-page-title text-[var(--text-primary)]">
            NOC Operations &amp; Telemetry Overview
          </h1>

          <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
            Live multi-source alarm ingestion, 5-minute sliding window incident correlation, and topology impact tracking across carrier sites.
          </p>
        </div>

        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center lg:items-end xl:items-center justify-end gap-3">
          {/* Operational Quick Readout */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="glass-subtle inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[var(--text-primary)] font-medium">
              <Activity className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>
                <strong className="tabular-nums">{activeAlarms}</strong> active /{' '}
                <strong className="tabular-nums">{totalAlarms}</strong> total
              </span>
            </span>

            {criticalCount > 0 ? (
              <Link
                href="/alarms?severity=CRITICAL"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl backdrop-blur-sm bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] font-semibold hover:opacity-90 transition-opacity"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{criticalCount} P1 Critical</span>
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl backdrop-blur-sm bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success-text)] font-semibold">
                <span>0 P1 Critical</span>
              </span>
            )}

            <span className="glass-subtle px-2.5 py-1.5 rounded-xl text-[var(--text-secondary)] font-medium">
              <strong className="text-[var(--text-primary)] tabular-nums">{openEvents}</strong> open events •{' '}
              <strong className="text-[var(--status-success-text)] tabular-nums">{noiseReductionPercent}%</strong> suppressed
            </span>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={onRefresh}
            isLoading={isRefreshing}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh Telemetry'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NetworkHeroWebGL;
