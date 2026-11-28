import { useState } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, UserCheck, ShieldCheck, ArrowRight } from 'lucide-react';
import type { SessionContext, UserRole } from '../types/audit';

interface LoginViewProps {
  onLogin: (session: SessionContext) => void;
}

const APP_PRESETS = [
  'Enterprise Operations Portal',
  'Insurance & Claims Workbench',
  'Manufacturing & Supply Hub',
  'BFSI Vendor Onboarding App',
];

export function LoginView({ onLogin }: LoginViewProps) {
  const [userName, setUserName] = useState('Ananya Sharma');
  const [appContext, setAppContext] = useState('Enterprise Operations Portal');
  const [adminName, setAdminName] = useState('Vikram Mehta (CIO)');

  const submitRole = (role: UserRole) => {
    onLogin({
      role,
      name: role === 'user' ? userName.trim() || 'Operations User' : adminName.trim() || 'AI Governance Admin',
      applicationContext: role === 'user' ? appContext.trim() || 'Enterprise Operations Portal' : 'AI Governance Console',
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-4xl"
      >
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#6BA8A0]/12 px-3.5 py-1.5 text-xs font-medium text-[#356B64]">
            <Sparkles className="h-3.5 w-3.5" />
            AgentHub · Composable Enterprise AI Platform
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#2D3B45] sm:text-4xl">
            Build any enterprise workflow. Govern every agent decision.
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[#6B7C88]">
            Choose a role to present the end-to-end journey: run real business operations in the <strong>User Portal</strong>, then switch to the <strong>Admin Console</strong> to inspect which agent ran, when, what it executed, and how it reasoned.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* User Login Card */}
          <div className="glass-card flex flex-col justify-between p-7">
            <div>
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6BA8A0]/15 text-[#4A857D]">
                <UserCheck className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-[#2D3B45]">User Login · Application Portal</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7C88]">
                Run end-to-end business journeys (Claims, Retail Replenishment, Manufacturing Maintenance, and Employee Onboarding) with AI agents orchestrating behind the scenes.
              </p>

              <div className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="login-user-name" className="mb-1 block text-xs font-medium text-[#2D3B45]">
                    User Name
                  </label>
                  <input
                    id="login-user-name"
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45] focus:border-[#6BA8A0]"
                  />
                </div>

                <div>
                  <label htmlFor="login-app-context" className="mb-1 block text-xs font-medium text-[#2D3B45]">
                    Application Use Case
                  </label>
                  <input
                    id="login-app-context"
                    type="text"
                    value={appContext}
                    onChange={(e) => setAppContext(e.target.value)}
                    className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45] focus:border-[#6BA8A0]"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {APP_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAppContext(preset)}
                        className={`rounded-lg px-2 py-1 text-[11px] transition ${
                          appContext === preset
                            ? 'bg-[#6BA8A0]/15 font-medium text-[#356B64]'
                            : 'bg-[#F7FAFB] text-[#6B7C88] hover:text-[#2D3B45]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => submitRole('user')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#4A857D] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#3B6F68]"
            >
              Sign in as User
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Admin Login Card */}
          <div className="glass-card flex flex-col justify-between p-7">
            <div>
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8FB8DE]/20 text-[#3F6E9A]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-[#2D3B45]">Admin Login · AI Governance</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7C88]">
                Executive observability console showing every agent invocation across applications: timestamp, operator, tools called, decision, and full step-by-step reasoning analysis.
              </p>

              <div className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="login-admin-name" className="mb-1 block text-xs font-medium text-[#2D3B45]">
                    Administrator
                  </label>
                  <input
                    id="login-admin-name"
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full rounded-xl border border-[#E7EEF2] bg-white px-3.5 py-2 text-xs text-[#2D3B45] focus:border-[#6BA8A0]"
                  />
                </div>

                <div className="soft-inset p-3.5 text-xs text-[#6B7C88] space-y-1.5">
                  <div className="font-semibold text-[#2D3B45]">What Admin View tracks (In-Memory):</div>
                  <div>• Which agent ran & which application invoked it</div>
                  <div>• Exact timestamp, latency, and Live vs. Demo mode</div>
                  <div>• Operation performed, outcome & full reasoning steps</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => submitRole('admin')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#8FB8DE] bg-white px-4 py-2.5 text-sm font-medium text-[#2D3B45] transition hover:bg-[#8FB8DE]/12"
            >
              Sign in as Admin
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
