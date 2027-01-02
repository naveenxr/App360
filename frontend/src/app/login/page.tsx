'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import AppLogo from '../../components/common/AppLogo';
import {
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  CheckCircle2,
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
    <div className="min-h-screen relative overflow-hidden flex flex-col justify-between p-6 sm:p-8 lg:p-10 text-[var(--text-primary)] bg-[#0E0D1D]">
      {/* Official Cyber Cloud Operations Background Image */}
      <Image
        src="/brand/login-bg.jpg"
        alt=""
        fill
        priority
        unoptimized
        aria-hidden="true"
        className="object-cover object-center select-none pointer-events-none"
      />

      {/* Subtle Dark Edge Vignette Only (keeps uploaded background crisp in both Light and Dark themes) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0C0B1A]/48 via-[#0C0B1A]/12 to-[#0C0B1A]/68"
      />

      {/* Subtle Ambient Network Particle Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-35"
      >
        <NetworkCanvas />
      </div>

      {/* Subtle Violet Ambient Glow behind Center Glass Card */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/3 h-80 w-80 rounded-full bg-violet-500/15 blur-[110px]" />
        <div className="absolute bottom-1/4 right-1/3 h-72 w-72 rounded-full bg-amber-400/10 blur-[110px]" />
      </div>

      {/* Top Bar: Official Transparent App360 Logo (Left) + Theme Toggle (Right) */}
      <header className="relative z-20 w-full flex items-center justify-between gap-4">
        <AppLogo
          variant="horizontal"
          size="lg"
          framed={false}
          invertedText
          showTagline
          priority
        />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          className="glass-surface glass-interactive p-2.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Dead-Center Sign-In Container */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center py-6">
        <div className="glass-elevated animate-reveal-up w-full max-w-[390px] rounded-2xl p-6 sm:p-8">
          <div className="mb-6 text-center">
            <h2 className="type-section-title">Sign In</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Access your NOC console. All sessions are JWT-authenticated and RBAC-enforced.
            </p>
          </div>

          {error && (
            <div className="animate-toast-in mb-5 p-3.5 rounded-lg bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-[var(--status-critical-text)] text-xs flex items-center gap-2.5">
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
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[var(--glass-subtle-bg)] backdrop-blur-sm border border-[var(--glass-border)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all"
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
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[var(--glass-subtle-bg)] backdrop-blur-sm border border-[var(--glass-border)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:bg-[var(--glass-elevated-bg)] focus:ring-2 focus:ring-[var(--accent-primary)]/18 transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 mt-1 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] active:scale-[0.98] text-white text-xs font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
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
        </div>
      </main>

      {/* Footer Status Strip */}
      <footer className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-200/80">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>App360 Carrier-grade NOC &copy; 2026. Enterprise RBAC Enforced.</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider">
          <span>7 Sites</span>
          <span>•</span>
          <span>12 Devices</span>
          <span>•</span>
          <span>99.9% Fidelity</span>
        </div>
      </footer>
    </div>
  );
}
