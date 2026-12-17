import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CreditCard, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { normalizePlan, PLAN_LABELS } from '@/config/planPermissions';

const SUPPORT_EMAIL = 'admin@creatives-takeover.com';

/** subscription_end arrives as an ISO string or a Unix timestamp (seconds or ms). */
const formatEndDate = (value: string | null) => {
  if (!value) return null;
  const numeric = /^\d+$/.test(value) ? Number(value) : null;
  const date = numeric === null ? new Date(value) : new Date(numeric < 1e12 ? numeric * 1000 : numeric);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

/**
 * Plan & billing in Settings: the one place a paying user changes their card,
 * downloads invoices or cancels (Stripe's billing portal). Terms section 7
 * points here, so keep the wording in step with it.
 */
export function BillingSettingsCard() {
  const { user } = useAuth();
  const { subscriptionData, loading, actionLoading, openCustomerPortal } = useSubscription({ fetchTiers: false });
  const [noCustomer, setNoCustomer] = useState(false);

  const plan = normalizePlan(subscriptionData.subscription_tier);
  const planLabel = PLAN_LABELS[plan];
  const paying = subscriptionData.subscribed;
  // A program's pilot plan raises the tier without a Stripe subscription.
  const programPlan = !paying && plan !== 'rookie';
  const periodEnds = formatEndDate(subscriptionData.subscription_end);

  const manage = async () => {
    setNoCustomer(false);
    const result = await openCustomerPortal();
    if (result === 'no_customer') setNoCustomer(true);
  };

  let description: string;
  if (loading) description = 'Checking your plan…';
  else if (paying) description = `You are on the ${planLabel} plan.${periodEnds ? ` Your current billing period ends on ${periodEnds}.` : ''}`;
  else if (programPlan) description = `Your ${planLabel} plan is provided by your program, so there is nothing to pay or cancel here.`;
  else description = `You are on the free ${PLAN_LABELS.rookie} plan.`;

  return (
    <Card id="billing" className="scroll-mt-24 border-border/60 bg-card/80 backdrop-blur-sm md:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <CreditCard className="h-5 w-5 text-primary" aria-hidden="true" />
          Plan &amp; billing
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {paying ? (
          <>
            <Button type="button" onClick={() => void manage()} disabled={actionLoading} className="w-full justify-between sm:w-auto sm:gap-6">
              {actionLoading ? 'Opening billing…' : 'Manage subscription'}
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
            <p className="text-sm text-muted-foreground">
              Update your card, download invoices or cancel. If you cancel, your paid access continues until the end of the
              current billing period, then your account moves to the free plan. Your saved work stays.
            </p>
            {noCustomer && (
              <p role="alert" className="text-sm text-foreground">
                We could not find a billing account for {user?.email || 'your email'}. Email{' '}
                <a className="text-primary underline-offset-4 hover:underline" href={`mailto:${SUPPORT_EMAIL}?subject=Cancel%20or%20change%20my%20plan`}>
                  {SUPPORT_EMAIL}
                </a>{' '}
                and we will change or cancel your plan for you.
              </p>
            )}
          </>
        ) : (
          !loading && !programPlan && (
            <Button asChild variant="outline" className="w-full justify-between sm:w-auto sm:gap-6">
              <Link to="/pricing">
                See plans
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )
        )}
      </CardContent>
    </Card>
  );
}
