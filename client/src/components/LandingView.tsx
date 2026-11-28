import { motion } from 'framer-motion';
import { ArrowRight, ShieldAlert, Boxes, Activity, UserPlus } from 'lucide-react';

export type JourneyViewId =
  | 'claims-journey'
  | 'retail-journey'
  | 'manufacturing-journey'
  | 'onboarding-journey';

interface LandingViewProps {
  onSelectJourney: (id: JourneyViewId) => void;
  applicationContext?: string;
}

const JOURNEYS: Array<{
  id: JourneyViewId;
  tag: string;
  title: string;
  description: string;
  impact: string;
  accentBg: string;
  accentText: string;
  Icon: typeof ShieldAlert;
}> = [
  {
    id: 'claims-journey',
    tag: 'Journey 01 · Claims & Risk',
    title: 'Claims Management Journey',
    description:
      'Initiate a claim with photo & supporting docs → Document validation & Reviewer sign-off → Sales Claim scoring → Always-on CSM Chatbot.',
    impact: 'End-to-end claim governance',
    accentBg: 'bg-[#6BA8A0]/15',
    accentText: 'text-[#4A857D]',
    Icon: ShieldAlert,
  },
  {
    id: 'retail-journey',
    tag: 'Journey 02 · Retail & Supply',
    title: 'Retail Warehouse & Store Replenishment',
    description:
      'Scan 25 SKUs across regional retail hubs, identify lead-time stockout risks, and approve supplier PO dispatches.',
    impact: '₹1.8L+ stockout risk avoided',
    accentBg: 'bg-[#8FB8DE]/20',
    accentText: 'text-[#3F6E9A]',
    Icon: Boxes,
  },
  {
    id: 'manufacturing-journey',
    tag: 'Journey 03 · Manufacturing',
    title: 'Plant Asset Health & Capex Flow',
    description:
      'Monitor factory machinery vibration and thermal drift, model repair vs. replacement ROI, and schedule 90-day maintenance.',
    impact: '₹9.4L unplanned downtime prevented',
    accentBg: 'bg-[#7FC8A9]/20',
    accentText: 'text-[#3A7D60]',
    Icon: Activity,
  },
  {
    id: 'onboarding-journey',
    tag: 'Journey 04 · People Ops (Chatbot)',
    title: 'Employee Onboarding Assistant',
    description:
      'Conversational new-hire onboarding concierge covering Day-1 KYC & payroll documents, Okta SSO, laptop setup, and benefits.',
    impact: '24/7 guided Day-1 readiness',
    accentBg: 'bg-[#F2C6A0]/25',
    accentText: 'text-[#8F5A2B]',
    Icon: UserPlus,
  },
];

export function LandingView({ onSelectJourney, applicationContext }: LandingViewProps) {
  return (
    <div className="mx-auto max-w-5xl py-8">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="mb-10"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#4A857D]">
          {applicationContext ?? 'Enterprise Operations Portal'}
        </p>
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight text-[#2D3B45] sm:text-4xl">
          Business workflows powered silently by coordinated AI agents.
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#6B7C88]">
          Select a business journey below. Behind the scenes, specialized AI agents verify documents, forecast stock, score claims, diagnose equipment, and assist employees — with every step audited in Admin View.
        </p>
      </motion.div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {JOURNEYS.map((j, idx) => {
          const Icon = j.Icon;
          return (
            <motion.button
              key={j.id}
              type="button"
              onClick={() => onSelectJourney(j.id)}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: idx * 0.05, ease: 'easeOut' }}
              whileHover={{ y: -3 }}
              className="glass-card group flex flex-col justify-between p-7 text-left transition-shadow hover:shadow-[0_14px_36px_rgba(107,168,160,0.12)]"
            >
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${j.accentBg} ${j.accentText}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-[#4A857D]">{j.tag}</span>
                </div>

                <h2 className="text-lg font-semibold tracking-tight text-[#2D3B45] transition-colors group-hover:text-[#4A857D]">
                  {j.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#6B7C88]">{j.description}</p>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#E7EEF2] pt-4 text-xs">
                <span className="font-medium text-[#2D3B45]">{j.impact}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#4A857D] transition-transform group-hover:translate-x-1">
                  Open Journey
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
