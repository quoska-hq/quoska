-- Extend the list of accepted plans without changing any subscription.
ALTER TABLE public.tenants
  DROP CONSTRAINT tenants_plan_check,
  ADD CONSTRAINT tenants_plan_check
    CHECK (plan IN ('free', 'team', 'team_plus', 'business', 'pro'));

COMMENT ON COLUMN public.tenants.plan IS
  'Subscription plan: free (≤3), team (≤10), team_plus (≤25), business (≤50), legacy pro (unlimited).';
