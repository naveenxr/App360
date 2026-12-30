'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import {
  Activity,
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Shield,
  Wifi,
  Server,
  Radio,
  Sun,
  Moon,
} from 'lucide-react';

interface Node {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  pulse: number;
  pulseSpeed: number;
  type: 'hub' | 'node' | 'endpoint';
}

interface Edge {
  from: number;
  to: number;
  alpha: number;
  active: boolean;
  progress: number;
  speed: number;
}

function NetworkCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let nodes: Node[] = [];
    let edges: Edge[] = [];

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const initNetwork = () => {
      nodes = [];
      edges = [];
      const count = Math.floor((canvas.width * canvas.height) / 14000);
      const total = Math.max(18, Math.min(count, 40));

      for (let i = 0; i < total; i++) {
        const type: Node['type'] = i < 3 ? 'hub' : i < 10 ? 'node' : 'endpoint';
        nodes.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          vx: (Math.random() - 0.5) * 0.25,
          vy: (Math.random() - 0.5) * 0.25,
          r: type === 'hub' ? 5 : type === 'node' ? 3.5 : 2.5,
          alpha: 0.6 + Math.random() * 0.4,
          pulse: Math.random() * Math.PI * 2,
          pulseSpeed: 0.02 + Math.random() * 0.025,
          type,
        });
      }

      const maxDist = canvas.width * 0.22;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDist) {
            edges.push({
              from: i,
              to: j,
              alpha: 0.08 + Math.random() * 0.14,
              active: Math.random() < 0.25,
              progress: Math.random(),
              speed: 0.003 + Math.random() * 0.007,
            });
          }
        }
      }
    };
    initNetwork();

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const edge of edges) {
        const a = nodes[edge.from];
        const b = nodes[edge.to];
        const dx = b.x - a.x;
        const dy = b.y - a.y;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(167,139,250,${edge.alpha})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();

        if (edge.active) {
          edge.progress += edge.speed;
          if (edge.progress > 1) {
            edge.progress = 0;
            edge.active = Math.random() < 0.7;
          }
          const px = a.x + dx * edge.progress;
          const py = a.y + dy * edge.progress;
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(196,181,253,0.95)';
          ctx.fill();
        } else if (Math.random() < 0.002) {
          edge.active = true;
        }
      }

      for (const node of nodes) {
        node.x += node.vx;
        node.y += node.vy;
        node.pulse += node.pulseSpeed;

        if (node.x < 0 || node.x > canvas.width) node.vx *= -1;
        if (node.y < 0 || node.y > canvas.height) node.vy *= -1;

        const pulseFactor = 0.85 + 0.15 * Math.sin(node.pulse);
        const baseColor =
          node.type === 'hub'
            ? '124,58,237'
            : node.type === 'node'
              ? '167,139,250'
              : '196,181,253';

        if (node.type === 'hub') {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.r * 3.5 * pulseFactor, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${baseColor},0.06)`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(node.x, node.y, node.r * 2 * pulseFactor, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${baseColor},0.14)`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r * pulseFactor, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${baseColor},${node.alpha})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r * 0.45 * pulseFactor, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
      }

      animId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ display: 'block' }}
    />
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading: authLoading } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.replace('/dashboard');
    }
  }, [isAuthenticated, authLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please provide both email and password.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { message?: string; error?: { message?: string } } };
        message?: string;
      };
      const errorMsg = !axiosErr?.response
        ? 'Unable to reach the authentication server (network or CORS error).'
        : axiosErr.response.data?.error?.message ||
          axiosErr.response.data?.message ||
          'Authentication failed. Please verify your credentials.';
      setError(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Panel: NOC Constellation Canvas */}
      <div
        className="hidden lg:flex lg:flex-1 relative overflow-hidden flex-col justify-between p-12 border-r border-[#3B3555]"
        style={{
          background: 'linear-gradient(145deg, #121122 0%, #17152B 55%, #24213D 100%)',
        }}
      >
        <NetworkCanvas />

        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#7C3AED] flex items-center justify-center shadow-lg shadow-[#7C3AED]/30">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-[#F5F3FF] font-bold text-lg tracking-tight">App360</span>
              <p className="text-[#C4B5FD]/80 text-[11px] font-medium tracking-wider uppercase">
                Carrier-grade NOC Platform
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-5 max-w-lg">
          <h2 className="text-[#F5F3FF] text-3xl font-bold leading-tight">
            Enterprise Network <br />
            <span className="text-[#A78BFA]">Operations & AIOps</span>
          </h2>

          <div className="grid grid-cols-1 gap-3.5 pt-2">
            {[
              {
                icon: <Wifi className="w-4 h-4" />,
                title: 'Multi-Source Telemetry',
                desc: 'SolarWinds, OpenNMS & Cloud Agent ingestion with lossless raw preservation',
              },
              {
                icon: <Server className="w-4 h-4" />,
                title: 'AIOps Correlation Engine',
                desc: '5-minute sliding window alarm coalescing & noise suppression',
              },
              {
                icon: <Radio className="w-4 h-4" />,
                title: 'Real-time Monitoring',
                desc: 'Live Socket.IO push updates across dashboards and geospatial topology',
              },
              {
                icon: <Shield className="w-4 h-4" />,
                title: 'Dynamic RBAC & AI Copilot',
                desc: 'MongoDB-driven authorization with Human-in-the-Loop incident governance',
              },
            ].map((f, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="mt-0.5 w-8 h-8 rounded-lg bg-[#A78BFA]/12 border border-[#A78BFA]/25 flex items-center justify-center text-[#A78BFA] shrink-0">
                  {f.icon}
                </div>
                <div>
                  <p className="text-[#F5F3FF] text-xs font-semibold">{f.title}</p>
                  <p className="text-[#B6B0CA] text-[11px] mt-0.5">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-3 max-w-lg">
          {[
            { label: 'Monitored Sites', value: '7' },
            { label: 'Network Devices', value: '12' },
            { label: 'Alarm Fidelity', value: '99.9%' },
          ].map((s, i) => (
            <div key={i} className="rounded-lg border border-[#3B3555] bg-[#24213D]/70 p-3 text-center">
              <p className="text-[#C4B5FD] font-bold text-lg">{s.value}</p>
              <p className="text-[#B6B0CA] text-[10px] mt-0.5 uppercase tracking-wider">{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Right Panel: Theme-Aware Sign-In Surface */}
      <div className="flex-1 lg:max-w-[480px] flex flex-col justify-center items-center p-6 sm:p-10 relative bg-[var(--bg-canvas)]">
        {/* Theme toggle top-right */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          className="absolute top-5 right-5 p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] shadow-sm transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Mobile Brand Header */}
        <div className="lg:hidden mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[var(--accent-btn)] text-white shadow-md mb-3">
            <Activity className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">App360 NOC Portal</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Enterprise Telemetry Ingestion & AIOps Platform
          </p>
        </div>

        <div className="w-full max-w-[380px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl p-6 sm:p-8 shadow-[var(--shadow-card)]">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">Sign In</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Access your NOC console. All sessions are JWT-authenticated and RBAC-enforced.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@app360.internal"
                  required
                  autoComplete="email"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:ring-2 focus:ring-[var(--accent-primary)]/15 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:ring-2 focus:ring-[var(--accent-primary)]/15 transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 mt-1 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Sign In to NOC Console</span>
              )}
            </button>
          </form>

          <div className="mt-5 p-3 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] flex items-start gap-2.5">
            <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <p className="text-[11px] text-[var(--accent-soft-text)] leading-relaxed">
              This portal enforces enterprise RBAC. Unauthorized access attempts are logged and audited.
            </p>
          </div>
        </div>

        <div className="mt-8 text-center text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success-text)]" />
          <span>App360 Carrier-grade NOC &copy; 2026. Enterprise RBAC Enforced.</span>
        </div>
      </div>
    </div>
  );
}
