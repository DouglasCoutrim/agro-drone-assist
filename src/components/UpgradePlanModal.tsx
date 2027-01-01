import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Check, Crown, Sparkles, User, Zap, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import {
  formatPlanPrice,
  osLimitLabel,
  peopleCountLabel,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';

interface UpgradePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: 'os' | 'users' | 'feature';
  currentPlan?: string;
}

const PLAN_ICONS: Record<PublicPlanSlug, LucideIcon> = {
  mei: User,
  bronze: Zap,
  prata: Sparkles,
  ouro: Crown,
};

export function UpgradePlanModal({ open, onOpenChange, reason = 'feature', currentPlan }: UpgradePlanModalProps) {
  const navigate = useNavigate();
  const { plans } = usePublicPlans();

  const reasonText = {
    os: 'Você atingiu o limite mensal de Ordens de Serviço do seu plano.',
    users: 'Você atingiu o limite de usuários do seu plano.',
    feature: 'Este recurso não está disponível no seu plano atual.',
  }[reason];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Faça upgrade do seu plano</DialogTitle>
          <DialogDescription>{reasonText} Escolha o plano ideal para crescer.</DialogDescription>
        </DialogHeader>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-4">
          {plans.map(p => {
            const Icon = PLAN_ICONS[p.slug];
            const catalogPlan = p.catalog;
            const isCurrent = currentPlan === p.slug;
            const recommended = p.slug === 'prata';
            return (
              <Card key={p.slug} className={`p-5 relative flex flex-col ${recommended ? 'border-primary ring-2 ring-primary/30' : ''}`}>
                {recommended && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs px-3 py-1 rounded-full font-medium whitespace-nowrap">
                    Recomendado
                  </span>
                )}
                <Icon className="h-8 w-8 text-primary mb-2" />
                <h3 className="text-xl font-bold">{catalogPlan.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{catalogPlan.tagline}</p>
                <div className="text-3xl font-black mt-2">
                  {formatPlanPrice(p.monthly_price)}
                  <span className="text-sm font-normal text-muted-foreground">/mês</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {peopleCountLabel(p.max_users)} · {osLimitLabel(p.max_os_per_month)}
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  {catalogPlan.youCan.slice(0, 4).map(h => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full mt-5"
                  variant={recommended ? 'default' : 'outline'}
                  disabled={isCurrent}
                  onClick={() => { onOpenChange(false); navigate('/assinatura'); }}
                >
                  {isCurrent ? 'Plano atual' : 'Escolher este plano'}
                </Button>
              </Card>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
