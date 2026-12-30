import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarDays,
  CalendarRange,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';

interface AdminPanelProps {
  onBackToStore: () => void;
}

interface BestSellerItem {
  product_id: string;
  title: string;
  releases_count: number;
}

interface DashboardData {
  username: string;
  visitors: {
    today: number;
    this_week: number;
    this_month: number;
    current_month: string;
  };
  best_sellers: BestSellerItem[];
}

function formatMonthLabel(monthStr: string): string {
  const parts = monthStr.split('-');
  if (parts.length !== 2) return monthStr;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx)) return monthStr;
  const date = new Date(Date.UTC(year, monthIdx, 15));
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBackToStore }) => {
  // Token kept strictly in React memory (never persisted in browser storage)
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<string>('');
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string>('');

  const checkAdminStatus = useCallback(async () => {
    setCheckingStatus(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/status', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        needs_setup?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setAuthError(
          data.error || 'Não foi possível verificar o status administrativo.'
        );
        return;
      }
      setNeedsSetup(Boolean(data.needs_setup));
    } catch {
      setAuthError('Falha ao conectar com o servidor.');
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!token) {
      checkAdminStatus();
    }
  }, [token, checkAdminStatus]);

  const fetchDashboard = useCallback(async (activeToken: string) => {
    setDashboardLoading(true);
    setDashboardError('');
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as DashboardData & {
        error?: string;
      };

      if (res.status === 401) {
        setToken(null);
        setDashboard(null);
        setAuthError(
          data.error || 'Sua sessão expirou. Faça login novamente.'
        );
        return;
      }

      if (!res.ok) {
        setDashboardError(
          data.error || 'Não foi possível carregar os dados do painel.'
        );
        return;
      }

      setDashboard(data);
      if (data.username) {
        setAdminUser(data.username);
      }
    } catch {
      setDashboardError('Erro de conexão ao buscar estatísticas.');
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      fetchDashboard(token);
    }
  }, [token, fetchDashboard]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setAuthError('Informe o usuário e a senha.');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        needs_setup?: boolean;
        error?: string;
      };

      if (data.needs_setup) {
        setNeedsSetup(true);
        setAuthError(data.error || 'Configure o acesso inicial primeiro.');
        return;
      }

      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Usuário ou senha inválidos.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setAdminUser(data.username || cleanUser);
      setToken(data.token);
    } catch {
      setAuthError('Falha ao conectar com o servidor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setAuthError('O usuário deve ter pelo menos 3 caracteres.');
      return;
    }
    if (password.length < 8) {
      setAuthError('A senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('As senhas digitadas não coincidem.');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };

      if (!res.ok || !data.token) {
        if (res.status === 409) {
          setNeedsSetup(false);
        }
        setAuthError(
          data.error || 'Não foi possível concluir a configuração inicial.'
        );
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setNeedsSetup(false);
      setAdminUser(data.username || cleanUser);
      setToken(data.token);
    } catch {
      setAuthError('Falha ao conectar com o servidor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    const currentToken = token;
    setToken(null);
    setDashboard(null);
    setAdminUser('');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setAuthError('');

    if (currentToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-[#101010] text-[#E7DDC9] flex flex-col">
        <header className="border-b border-[#C69A43]/20 bg-[#0d0c0b]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#C69A43]" />
              <span className="font-display text-sm sm:text-base font-semibold tracking-wide">
                Biblioteca Arcano · Admin
              </span>
            </div>
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs text-[#E7DDC9]/75 hover:text-[#C69A43] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar à loja
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md bg-[#161412] border border-[#C69A43]/25 rounded-sm p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-sm bg-[#54252C]/50 border border-[#C69A43]/30 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#C69A43]" />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold text-[#E7DDC9]">
                  {needsSetup
                    ? 'Configurar Acesso'
                    : 'Painel Administrativo'}
                </h1>
                <p className="text-xs text-[#E7DDC9]/60 mt-0.5">
                  {needsSetup
                    ? 'Defina o usuário e a senha do primeiro acesso'
                    : 'Área restrita para consulta de acessos e ranking'}
                </p>
              </div>
            </div>

            {checkingStatus ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-[#E7DDC9]/65">
                <RefreshCw className="w-5 h-5 text-[#C69A43] animate-spin" />
                Verificando acesso administrativo...
              </div>
            ) : (
              <form
                onSubmit={needsSetup ? handleSetupSubmit : handleLoginSubmit}
                className="space-y-4"
                autoComplete="off"
              >
                <div>
                  <label
                    htmlFor="admin-username"
                    className="block text-xs font-medium text-[#E7DDC9]/80 mb-1.5"
                  >
                    Usuário
                  </label>
                  <input
                    id="admin-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Digite seu usuário"
                    className="w-full px-3.5 py-2.5 bg-[#101010] border border-[#C69A43]/25 rounded-sm text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/30 focus:outline-none focus:border-[#C69A43]"
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-[#E7DDC9]/80 mb-1.5"
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full px-3.5 py-2.5 pr-10 bg-[#101010] border border-[#C69A43]/25 rounded-sm text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/30 focus:outline-none focus:border-[#C69A43]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#E7DDC9]/50 hover:text-[#C69A43] transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {needsSetup && (
                  <div>
                    <label
                      htmlFor="admin-confirm-password"
                      className="block text-xs font-medium text-[#E7DDC9]/80 mb-1.5"
                    >
                      Confirmar senha
                    </label>
                    <input
                      id="admin-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a senha"
                      className="w-full px-3.5 py-2.5 bg-[#101010] border border-[#C69A43]/25 rounded-sm text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/30 focus:outline-none focus:border-[#C69A43]"
                      required
                    />
                    <p className="text-[11px] text-[#E7DDC9]/50 mt-2 leading-relaxed">
                      Você também pode definir as variáveis{' '}
                      <span className="text-[#C69A43]">ADMIN_USERNAME</span> e{' '}
                      <span className="text-[#C69A43]">ADMIN_PASSWORD</span> em
                      Settings → Secrets no servidor.
                    </p>
                  </div>
                )}

                {authError && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 bg-[#54252C]/40 border border-[#C69A43]/30 rounded-sm text-xs text-[#E7DDC9]"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 px-4 bg-[#C69A43] hover:bg-[#d4aa55] disabled:opacity-60 text-[#101010] font-semibold text-sm rounded-sm transition-colors cursor-pointer"
                >
                  {authLoading
                    ? 'Validando...'
                    : needsSetup
                    ? 'Salvar e entrar'
                    : 'Entrar'}
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#101010] text-[#E7DDC9] flex flex-col">
      <header className="border-b border-[#C69A43]/20 bg-[#0d0c0b]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-sm bg-[#54252C]/50 border border-[#C69A43]/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#C69A43]" />
            </div>
            <div>
              <h1 className="font-display text-base sm:text-lg font-semibold text-[#E7DDC9] leading-tight">
                Painel Administrativo
              </h1>
              <p className="text-xs text-[#E7DDC9]/55">
                Biblioteca Arcano{adminUser ? ` · ${adminUser}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => fetchDashboard(token)}
              disabled={dashboardLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#C69A43]/30 text-[#E7DDC9]/90 hover:border-[#C69A43] hover:text-[#C69A43] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${dashboardLoading ? 'animate-spin' : ''}`}
              />
              Atualizar
            </button>

            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E7DDC9]/15 text-[#E7DDC9]/75 hover:text-[#E7DDC9] hover:border-[#E7DDC9]/35 rounded-sm transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar à loja
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#54252C]/60 hover:bg-[#54252C] border border-[#C69A43]/25 text-[#E7DDC9] rounded-sm transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {dashboardError && (
          <div
            role="alert"
            className="px-4 py-3 bg-[#54252C]/40 border border-[#C69A43]/35 rounded-sm text-sm text-[#E7DDC9]"
          >
            {dashboardError}
          </div>
        )}

        {/* 1. Controle de acessos ao site */}
        <section aria-labelledby="acessos-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#C69A43]/15 pb-3">
            <div>
              <h2
                id="acessos-heading"
                className="font-display text-lg sm:text-xl font-semibold text-[#E7DDC9]"
              >
                Controle de Acessos
              </h2>
              <p className="text-xs text-[#E7DDC9]/60 mt-1">
                Visitantes únicos contabilizados por período
                {dashboard?.visitors.current_month
                  ? ` · Referência: ${formatMonthLabel(dashboard.visitors.current_month)}`
                  : ''}
              </p>
            </div>
            <p className="text-[11px] text-[#E7DDC9]/45">
              Limpeza automática dos registros ao final de cada mês
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <article className="bg-[#161412] border border-[#C69A43]/25 rounded-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium uppercase tracking-wider text-[#C69A43]">
                  Hoje
                </span>
                <Calendar className="w-4 h-4 text-[#C69A43]/80" />
              </div>
              <p className="font-display text-3xl sm:text-4xl font-semibold text-[#E7DDC9] tabular-nums">
                {dashboardLoading && !dashboard
                  ? '—'
                  : (dashboard?.visitors.today ?? 0).toLocaleString('pt-BR')}
              </p>
              <p className="text-xs text-[#E7DDC9]/55 mt-1.5">
                Visitantes do dia
              </p>
            </article>

            <article className="bg-[#161412] border border-[#C69A43]/25 rounded-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium uppercase tracking-wider text-[#C69A43]">
                  Esta semana
                </span>
                <CalendarRange className="w-4 h-4 text-[#C69A43]/80" />
              </div>
              <p className="font-display text-3xl sm:text-4xl font-semibold text-[#E7DDC9] tabular-nums">
                {dashboardLoading && !dashboard
                  ? '—'
                  : (dashboard?.visitors.this_week ?? 0).toLocaleString('pt-BR')}
              </p>
              <p className="text-xs text-[#E7DDC9]/55 mt-1.5">
                Visitantes da semana
              </p>
            </article>

            <article className="bg-[#161412] border border-[#C69A43]/25 rounded-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium uppercase tracking-wider text-[#C69A43]">
                  Este mês
                </span>
                <CalendarDays className="w-4 h-4 text-[#C69A43]/80" />
              </div>
              <p className="font-display text-3xl sm:text-4xl font-semibold text-[#E7DDC9] tabular-nums">
                {dashboardLoading && !dashboard
                  ? '—'
                  : (dashboard?.visitors.this_month ?? 0).toLocaleString('pt-BR')}
              </p>
              <p className="text-xs text-[#E7DDC9]/55 mt-1.5">
                Visitantes do mês
              </p>
            </article>
          </div>
        </section>

        {/* 2. Livros mais vendidos */}
        <section aria-labelledby="ranking-heading" className="space-y-4">
          <div className="border-b border-[#C69A43]/15 pb-3">
            <h2
              id="ranking-heading"
              className="font-display text-lg sm:text-xl font-semibold text-[#E7DDC9] flex items-center gap-2"
            >
              <Trophy className="w-5 h-5 text-[#C69A43]" />
              Livros Mais Vendidos
            </h2>
            <p className="text-xs text-[#E7DDC9]/60 mt-1">
              Ranking baseado na quantidade de liberações de download confirmadas
            </p>
          </div>

          <div className="bg-[#161412] border border-[#C69A43]/25 rounded-sm overflow-hidden">
            {dashboardLoading && !dashboard ? (
              <div className="py-12 flex items-center justify-center gap-2.5 text-xs text-[#E7DDC9]/60">
                <RefreshCw className="w-4 h-4 text-[#C69A43] animate-spin" />
                Carregando ranking...
              </div>
            ) : !dashboard || dashboard.best_sellers.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <BookOpen className="w-7 h-7 text-[#C69A43]/40 mx-auto mb-2.5" />
                <p className="text-sm text-[#E7DDC9]/70">
                  Nenhuma liberação de download registrada ainda.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#C69A43]/20 bg-[#12100e] text-[11px] uppercase tracking-wider text-[#C69A43]">
                      <th scope="col" className="py-3.5 px-4 sm:px-5 w-16">
                        #
                      </th>
                      <th scope="col" className="py-3.5 px-4 sm:px-5">
                        Livro
                      </th>
                      <th
                        scope="col"
                        className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap"
                      >
                        Downloads liberados
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C69A43]/10">
                    {dashboard.best_sellers.map((item, idx) => (
                      <tr
                        key={item.product_id}
                        className="hover:bg-[#1c1916] transition-colors"
                      >
                        <td className="py-3.5 px-4 sm:px-5 tabular-nums font-display font-semibold text-sm text-[#C69A43]">
                          {idx + 1}º
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 text-sm text-[#E7DDC9]">
                          {item.title}
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 text-right tabular-nums text-sm font-semibold text-[#E7DDC9]">
                          {item.releases_count.toLocaleString('pt-BR')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
