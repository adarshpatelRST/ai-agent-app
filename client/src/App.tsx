import { useEffect, useState } from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Home,
  ShieldCheck,
  LogOut,
  ArrowLeftRight,
  Workflow,
  Boxes,
  Activity,
  UserPlus,
} from 'lucide-react';
import type { SessionContext } from './types/audit';
import { setActiveTelemetrySession } from './hooks/useAgentStream';
import { isStaticPagesMode, setStaticPagesMode } from './utils/staticDemoEngine';
import { LandingView, type JourneyViewId } from './components/LandingView';
import { LoginView } from './components/LoginView';
import { AdminDashboard } from './components/AdminDashboard';
import { ClaimManagementJourney } from './components/ClaimManagementJourney';
import { RetailReplenishmentJourney } from './components/RetailReplenishmentJourney';
import { ManufacturingLifecycleJourney } from './components/ManufacturingLifecycleJourney';
import { EmployeeOnboardingJourney } from './components/EmployeeOnboardingJourney';

interface HealthInfo {
  model: string;
  hasApiKey: boolean;
  defaultDemoMode: boolean;
}

type UserView = 'home' | JourneyViewId;

const SIDEBAR_JOURNEYS: Array<{
  id: JourneyViewId;
  label: string;
  accentBg: string;
  accentText: string;
  Icon: typeof Workflow;
}> = [
  {
    id: 'claims-journey',
    label: 'Claims Journey',
    accentBg: 'bg-[#6BA8A0]/15',
    accentText: 'text-[#4A857D]',
    Icon: Workflow,
  },
  {
    id: 'retail-journey',
    label: 'Retail Replenishment',
    accentBg: 'bg-[#8FB8DE]/20',
    accentText: 'text-[#3F6E9A]',
    Icon: Boxes,
  },
  {
    id: 'manufacturing-journey',
    label: 'Manufacturing Ops',
    accentBg: 'bg-[#7FC8A9]/20',
    accentText: 'text-[#3A7D60]',
    Icon: Activity,
  },
  {
    id: 'onboarding-journey',
    label: 'Employee Onboarding',
    accentBg: 'bg-[#F2C6A0]/25',
    accentText: 'text-[#8F5A2B]',
    Icon: UserPlus,
  },
];

export default function App() {
  const [session, setSession] = useState<SessionContext | null>(null);
  const [activeView, setActiveView] = useState<UserView>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then(async (r) => {
        const ct = r.headers.get('content-type') ?? '';
        if (!r.ok || !ct.includes('application/json')) {
          throw new Error('Static host');
        }
        return (await r.json()) as HealthInfo;
      })
      .then((data) => {
        setStaticPagesMode(false);
        setHealth(data);
        setDemoMode(!data.hasApiKey ? true : data.defaultDemoMode);
      })
      .catch(() => {
        setStaticPagesMode(true);
        setDemoMode(true);
      });
  }, []);

  const handleLogin = (nextSession: SessionContext) => {
    setSession(nextSession);
    if (nextSession.role === 'user') {
      setActiveTelemetrySession(nextSession.name, nextSession.applicationContext);
      setActiveView('home');
    }
  };

  const handleQuickRoleSwitch = () => {
    if (!session) return;
    if (session.role === 'user') {
      setSession({
        role: 'admin',
        name: 'Vikram Mehta (CIO)',
        applicationContext: session.applicationContext,
      });
    } else {
      setSession({
        role: 'user',
        name: 'Ananya Sharma',
        applicationContext:
          session.applicationContext === 'AI Governance Console'
            ? 'Enterprise Operations Portal'
            : session.applicationContext,
      });
      setActiveView('home');
    }
  };

  if (!session) {
    return <LoginView onLogin={handleLogin} />;
  }

  const activeJourney = SIDEBAR_JOURNEYS.find((j) => j.id === activeView);

  const renderUserWorkspace = () => {
    switch (activeView) {
      case 'home':
        return (
          <LandingView
            onSelectJourney={(id) => setActiveView(id)}
            applicationContext={session.applicationContext}
          />
        );
      case 'claims-journey':
        return <ClaimManagementJourney demoMode={demoMode} />;
      case 'retail-journey':
        return <RetailReplenishmentJourney demoMode={demoMode} />;
      case 'manufacturing-journey':
        return <ManufacturingLifecycleJourney demoMode={demoMode} />;
      case 'onboarding-journey':
        return <EmployeeOnboardingJourney demoMode={demoMode} />;
    }
  };

  return (
    <div className="flex min-h-screen text-[#2D3B45]">
      {/* Quiet Collapsible Sidebar */}
      <aside
        aria-label="Business journeys navigation"
        className={`no-print sticky top-0 flex h-screen shrink-0 flex-col border-r border-[#E7EEF2] bg-white/75 backdrop-blur-md transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="flex h-15 items-center justify-between px-4">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => session.role === 'user' && setActiveView('home')}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#6BA8A0]/15 text-[#4A857D]">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-[#2D3B45]">
                AgentHub
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7C88] transition hover:bg-[#EFF6F5] hover:text-[#2D3B45]"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {session.role === 'admin' ? (
            <div className="flex items-center gap-3 rounded-xl bg-[#8FB8DE]/18 px-3 py-2.5 text-[13px] font-semibold text-[#3F6E9A]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span>Admin Governance</span>}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveView('home')}
                title="Application Overview"
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition ${
                  activeView === 'home'
                    ? 'bg-[#6BA8A0]/12 font-semibold text-[#356B64]'
                    : 'font-medium text-[#6B7C88] hover:bg-[#F7FAFB] hover:text-[#2D3B45]'
                }`}
              >
                <Home className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span>Overview</span>}
              </button>

              <div className="my-2.5 border-t border-[#E7EEF2]" />

              {!sidebarCollapsed && (
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7C88]">
                  Business Journeys
                </div>
              )}

              {SIDEBAR_JOURNEYS.map((journey) => {
                const isActive = activeView === journey.id;
                const Icon = journey.Icon;
                return (
                  <button
                    key={journey.id}
                    type="button"
                    onClick={() => setActiveView(journey.id)}
                    title={journey.label}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition ${
                      isActive
                        ? 'bg-[#6BA8A0]/12 font-semibold text-[#356B64]'
                        : 'font-medium text-[#6B7C88] hover:bg-[#F7FAFB] hover:text-[#2D3B45]'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        isActive ? 'bg-[#6BA8A0]/20 text-[#356B64]' : `${journey.accentBg} ${journey.accentText}`
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {!sidebarCollapsed && <span className="truncate">{journey.label}</span>}
                  </button>
                );
              })}
            </>
          )}
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-[#E7EEF2] px-4 py-3 text-[11px] text-[#6B7C88]">
            <div className="font-medium text-[#2D3B45] truncate">{session.name}</div>
            <div className="truncate">{session.role === 'admin' ? 'Administrator' : session.applicationContext}</div>
            <div className="mt-1 opacity-75">{health?.model ?? 'gemini-3-flash-preview'}</div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-15 items-center justify-between border-b border-[#E7EEF2] bg-white/65 px-6 backdrop-blur-md">
          <div className="flex items-center gap-2.5 text-sm">
            <button
              type="button"
              onClick={() => session.role === 'user' && setActiveView('home')}
              className="font-medium text-[#6B7C88] hover:text-[#2D3B45]"
            >
              {session.role === 'admin' ? 'Admin Console' : session.applicationContext}
            </button>
            {session.role === 'user' && activeJourney && (
              <>
                <span className="text-[#CBD7DE]">/</span>
                <span className="font-semibold text-[#2D3B45]">{activeJourney.label}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {session.role === 'user' && (
              isStaticPagesMode() ? (
                <span className="rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] px-3 py-1.5 text-xs font-medium text-[#3F6E9A]">
                  Demo Mode (Static Host)
                </span>
              ) : (
                <div
                  role="group"
                  aria-label="Execution mode"
                  className="inline-flex rounded-xl border border-[#E7EEF2] bg-[#F7FAFB] p-0.5 text-xs font-medium"
                >
                  <button
                    type="button"
                    onClick={() => setDemoMode(true)}
                    className={`rounded-lg px-3 py-1 transition ${
                      demoMode
                        ? 'bg-white text-[#2D3B45] shadow-xs'
                        : 'text-[#6B7C88] hover:text-[#2D3B45]'
                    }`}
                  >
                    Demo Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoMode(false)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 transition ${
                      !demoMode
                        ? 'bg-[#4A857D] text-white shadow-xs'
                        : 'text-[#6B7C88] hover:text-[#2D3B45]'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${!demoMode ? 'bg-[#7FC8A9]' : 'bg-[#6BA8A0]'}`} />
                    Live Gemini
                  </button>
                </div>
              )
            )}

            <button
              type="button"
              onClick={handleQuickRoleSwitch}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7EEF2] bg-white px-3 py-1.5 text-xs font-medium text-[#2D3B45] transition hover:border-[#6BA8A0] hover:text-[#4A857D]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {session.role === 'user' ? 'Admin View' : 'User Portal'}
            </button>

            <button
              type="button"
              onClick={() => setSession(null)}
              title="Sign Out"
              aria-label="Sign Out"
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#6B7C88] transition hover:bg-[#F7FAFB] hover:text-[#2D3B45]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-6 lg:px-8">
          {session.role === 'admin' ? <AdminDashboard /> : renderUserWorkspace()}
        </main>
      </div>
    </div>
  );
}
