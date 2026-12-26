import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Shield, DollarSign, FileText } from "lucide-react";
import { getRiskBadgeProps, type RiskLevel } from "@/lib/ai-agent-actions";

interface AgentRiskBadgeProps {
  risk: RiskLevel;
}

export function AgentRiskBadge({ risk }: AgentRiskBadgeProps) {
  const { variant, label } = getRiskBadgeProps(risk);
  const iconMap: Record<RiskLevel, ReactNode> = {
    normal: <Shield className="h-3 w-3" />,
    financial: <DollarSign className="h-3 w-3" />,
    fiscal: <FileText className="h-3 w-3" />,
    critical: <AlertTriangle className="h-3 w-3" />,
  };
  return (
    <Badge variant={variant} className="flex items-center gap-1">
      {iconMap[risk]}
      {label}
    </Badge>
  );
}
