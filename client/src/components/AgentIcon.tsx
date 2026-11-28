import {
  FileCheck2,
  Boxes,
  ShieldAlert,
  Activity,
  HeartHandshake,
} from 'lucide-react';
import type { AgentId } from '../types/agent';

export function AgentIcon({
  id,
  className = 'h-5 w-5',
}: {
  id: AgentId;
  className?: string;
}) {
  switch (id) {
    case 'document-verification':
      return <FileCheck2 className={className} />;
    case 'inventory-reminder':
      return <Boxes className={className} />;
    case 'claim-verification':
      return <ShieldAlert className={className} />;
    case 'machine-lifecycle':
      return <Activity className={className} />;
    case 'customer-success':
      return <HeartHandshake className={className} />;
  }
}
