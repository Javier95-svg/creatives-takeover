import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { getSessionSafely } from '@/integrations/supabase/auth';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { EmailOtpType } from '@supabase/supabase-js';
import { appendReturnParam, persistOnboardingReturn, sanitizeReturnPath } from '@/lib/authRedirect';
import { consumeCheckoutIntent, redirectToCheckoutIntent } from '@/lib/checkoutRedirect';
import { ICP_SEED_STORAGE_KEY } from '@/lib/icpSeed';
import { getSafeSessionStorage } from '@/lib/safeStorage';
import { clearLegacyDiscoveryCallRedirects } from '@/services/discoveryCallService';
import {
  clearOAuthAuthIntent,
  clearPendingReferralCode,
  getOAuthAuthIntent,
  getPendingReferralCode,
} from '@/lib/referral';
import { logInfo, logWarn, logError } from '@/lib/logger';
import { CONFIRMATION_LINK_USED, isUsedOrExpiredLinkError, ACCOUNT_SUSPENDED, isSuspendedAccountError } from '@/lib/authErrors';
import { applySignupActivationSource } from '@/lib/retentionSystem';
import { completeAttributedOAuthSignup } from '@/lib/signupAttribution';
import { trackJourneyEvent } from '@/lib/journeyOutcomes';

const NEW_ACCOUNT_MAX_AGE_MS = 10 * 60 * 1000;

function isNewlyCreatedUser(createdAt?: string): boolean {
  if (!createdAt) return false;
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs <= NEW_ACCOUNT_MAX_AGE_MS;
}

const AuthCallback = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'error' | 'success'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const callbackStarted = useRef(false);

  useEffect(() => {
    // This callback consumes OAuth return state and single-use confirmation
    // tokens. Effect replay must not run the consumption a second time.
    if (callbackStarted.current) return;
    callbackStarted.current = true;
    const handleAuthCallback = async () => {
      try {
        const pendingReturn = sanitizeReturnPath(searchParams.get('return') || localStorage.getItem('oauth_return_url'), '/app-entry');
        const redirectToLogin = (delay = 3000) => {
          const loginPath = appendReturnParam('/login', pendingReturn);
          setTimeout(() => navigate(loginPath), delay);
        };

        // Errors come in the query (OAuth) or, from Supabase's /verify link, in
        // the fragment, which this page used to ignore: a used confirmation link
        // then waited for a session that never came and said "Authentication failed".
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const error = searchParams.get('error') || hashParams.get('error');
        const errorCode = searchParams.get('error_code') || hashParams.get('error_code');
        const errorDescription = searchParams.get('error_description') || hashParams.get('error_description');

        if (error) {
          setStatus('error');
          if (isUsedOrExpiredLinkError({ code: errorCode, message: errorDescription })) {
            logWarn('Used or expired email link', { errorCode });
            setErrorMessage(CONFIRMATION_LINK_USED);
            toast.error(CONFIRMATION_LINK_USED, { duration: 10000 });
            redirectToLogin(6000);
            return;
          }
          if (isSuspendedAccountError({ code: errorCode, message: errorDescription })) {
            setErrorMessage(ACCOUNT_SUSPENDED);
            toast.error(ACCOUNT_SUSPENDED, { duration: 10000 });
            redirectToLogin(10000);
            return;
          }
          logError('OAuth error from URL', undefined, { error, errorDescription });
          toast.error(errorDescription || 'Authentication failed');
          redirectToLogin();
          return;
        }

        // Handle email confirmation callback parameters.
        // PKCE/email confirmation links often use token_hash + type.
        const tokenHash = searchParams.get('token_hash');
        const legacyToken = searchParams.get('token');
        const callbackType = searchParams.get('type');
        const isEmailConfirmation = !!callbackType && (callbackType === 'signup' || callbackType === 'email');

        if (tokenHash && callbackType) {
          const allowedTypes: EmailOtpType[] = ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email'];
          const otpType = callbackType as EmailOtpType;

          if (allowedTypes.includes(otpType)) {
            logInfo('PKCE email confirmation detected, verifying token_hash...');
            const { error: otpError } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: otpType,
            });

            if (otpError) {
              setStatus('error');
              if (isUsedOrExpiredLinkError({ code: (otpError as { code?: string }).code, message: otpError.message })) {
                logWarn('Used or expired email link', { type: otpType });
                setErrorMessage(CONFIRMATION_LINK_USED);
                toast.error(CONFIRMATION_LINK_USED, { duration: 10000 });
                redirectToLogin(6000);
                return;
              }
              logError('OTP verification error', otpError);
              toast.error('Email confirmation failed. Please request a new confirmation email.');
              redirectToLogin();
              return;
            }
          }
        } else if (legacyToken && callbackType === 'signup') {
          logInfo('Legacy email confirmation token detected.');
          toast.success('Email confirmed successfully!');
        }

        // Handle PKCE code exchange (for OAuth).
        //
        // The Supabase client runs with `detectSessionInUrl: true`, so it exchanges the
        // `?code=` itself during initialization, deletes the single-use code verifier, and
        // strips `code` from window.location via history.replaceState(). React Router never
        // sees that replaceState, so `searchParams` still carries the (now spent) code here.
        // Exchanging it a second time always fails — that failure is what showed users
        // "Authentication failed" and bounced them to /login on an account that was in fact
        // created and signed in. Only exchange when initialization did not already do it.
        const code = searchParams.get('code');
        if (code && !(await getSessionSafely())) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError && !(await getSessionSafely())) {
            logError('Code exchange error', exchangeError);
            setStatus('error');
            toast.error('Authentication failed');
            redirectToLogin();
            return;
          }
        }

        logInfo('Waiting for auth session...');

        // Wait for session to be established (works for both OAuth and email confirmation)
        const session = await getSessionSafely();

        if (session?.user) {
          logInfo('Auth successful, checking for return URL...');
          setStatus('success');

          const authIntent = getOAuthAuthIntent();
          const referralCode = getPendingReferralCode();
          const shouldClaimReferral =
            authIntent === 'signup' &&
            Boolean(referralCode) &&
            isNewlyCreatedUser(session.user.created_at);

          if (shouldClaimReferral && referralCode) {
            try {
              const { data: referralClaimed, error: referralError } = await supabase.rpc('claim_referral', {
                p_code: referralCode,
              });
              if (referralError) {
                throw referralError;
              }
              if (referralClaimed === true || referralClaimed === false) {
                clearPendingReferralCode();
              }
            } catch (referralError) {
              logWarn('Failed to claim referral after OAuth', { referralError });
            }
          }
          
          // Show appropriate success message
          if (isEmailConfirmation) {
            toast.success('Email confirmed! Welcome to Creatives Takeover!');
          } else {
            toast.success('Successfully signed in!');
          }
          
          clearLegacyDiscoveryCallRedirects();
          
          // Get return URL from localStorage (saved before OAuth redirect)
          const fallbackReturnUrl = getSafeSessionStorage().getItem(ICP_SEED_STORAGE_KEY)
            ? '/icp-builder'
            : '/app-entry';
          const returnUrl = sanitizeReturnPath(searchParams.get('return') || localStorage.getItem('oauth_return_url') || fallbackReturnUrl, '/app-entry');
          const oauthSource = localStorage.getItem('oauth_source');
          const oauthSignupMethod = localStorage.getItem('oauth_signup_method');
          completeAttributedOAuthSignup();
          
          // Restore BizMap progress if it exists
          const savedBizMapProgress = localStorage.getItem('oauth_bizmap_progress');
          if (savedBizMapProgress) {
            localStorage.setItem('bizmap_progress', savedBizMapProgress);
            localStorage.removeItem('oauth_bizmap_progress');
          }
          
          // Clean up OAuth-related localStorage
          localStorage.removeItem('oauth_return_url');
          localStorage.removeItem('oauth_source');
          localStorage.removeItem('oauth_signup_method');
          clearOAuthAuthIntent();

          // Preserve post-onboarding intent for first-time users.
          persistOnboardingReturn(returnUrl);
          await applySignupActivationSource({
            userId: session.user.id,
            source: oauthSource,
            returnUrl,
          }).catch((activationError) => {
            logWarn('Failed to apply signup activation source', { activationError });
          });
          if (
            isNewlyCreatedUser(session.user.created_at) &&
            oauthSource &&
            ['demo-try', 'icp-draft-unlock', 'hero-product-story', 'hero-icp-output'].includes(oauthSource ?? '')
          ) {
            const tool = oauthSource === 'demo-try' || oauthSource === 'hero-product-story' ? 'demo_studio' : 'icp_builder';
            trackJourneyEvent('journey_account_created_from_output', {
              tool,
              artifact_type: oauthSource === 'hero-product-story' ? 'demo_story' : tool === 'demo_studio' ? 'interactive_demo_preview' : 'customer_decision_preview',
              outcome_status: 'draft',
              source: oauthSource,
              return_path: returnUrl,
            });
          }

          // Track OAuth signup if source exists
          if (
            oauthSource &&
            oauthSource !== 'direct' &&
            (oauthSignupMethod === 'google' || oauthSignupMethod === 'linkedin' || oauthSignupMethod === 'x')
          ) {
            try {
              const { trackActivity } = await import('@/lib/activity');
              await trackActivity('user:signup_oauth', { provider: oauthSignupMethod, source: oauthSource });
            } catch (trackingError) {
              logWarn('Failed to track OAuth signup source', { trackingError });
            }
          }
          
          const { error: profileError } = await supabase
            .from('profiles')
            .select('onboarding_completed, quiz_completed, dashboard_bootstrap_source, user_preferences')
            .eq('id', session.user.id)
            .maybeSingle();

          if (profileError) {
            logError('Error resolving onboarding status after auth callback', profileError);
          }

          const destination = returnUrl;
          const pendingCheckoutIntent = consumeCheckoutIntent();
          if (pendingCheckoutIntent) {
            try {
              await redirectToCheckoutIntent(pendingCheckoutIntent);
            } catch (checkoutError) {
              logError('Unable to resume checkout after OAuth callback', checkoutError);
              toast.error('Checkout could not start. Please retry from Pricing.');
              navigate('/pricing', { replace: true });
            }
            return;
          }

          // Navigate to return URL. First-time dashboard users now see Day 1 Welcome on /dashboard.
          if (destination.includes('dream2plan') || (destination === returnUrl && savedBizMapProgress)) {
            toast.success("Restoring your business plan...");
            setTimeout(() => {
              navigate(destination);
            }, 500);
          } else {
            setTimeout(() => {
              navigate(destination);
            }, 500);
          }
        } else {
          logWarn('No session found, redirecting to login');
          setStatus('error');
          redirectToLogin(2000);
        }
      } catch (err) {
        logError('Auth callback error', err);
        setStatus('error');
        toast.error('Authentication failed');
        const pendingReturn = sanitizeReturnPath(localStorage.getItem('oauth_return_url'), '/app-entry');
        setTimeout(() => navigate(appendReturnParam('/login', pendingReturn)), 3000);
      }
    };

    void handleAuthCallback();
  }, [navigate, searchParams]);

  const getStatusMessage = () => {
    switch (status) {
      case 'loading':
        return 'Signing you in...';
      case 'success':
        return 'Welcome! Redirecting...';
      case 'error':
        return errorMessage ?? 'Authentication failed. Redirecting...';
      default:
        return 'Processing...';
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'loading':
        return 'text-primary';
      case 'success':
        return 'text-success';
      case 'error':
        return 'text-destructive';
      default:
        return 'text-muted-foreground';
    }
  };

  return (
    <>
      <Helmet>
        <title>Creatives Takeover</title>
        <meta name="description" content="Completing authentication process" />
      </Helmet>

      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted">
        <div className="text-center space-y-6 p-8">
          <div className="flex justify-center">
            {status === 'loading' ? (
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
            ) : status === 'success' ? (
              <div className="h-12 w-12 rounded-full bg-success-subtle flex items-center justify-center">
                <svg className="h-6 w-6 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
            ) : (
              <div className="h-12 w-12 rounded-full bg-destructive-subtle flex items-center justify-center">
                <svg className="h-6 w-6 text-destructive" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
            )}
          </div>
          
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">
              {status === 'success' ? 'Welcome!' : status === 'error' ? 'Oops!' : 'Authenticating...'}
            </h1>
            <p className={`text-lg ${getStatusColor()}`}>
              {getStatusMessage()}
            </p>
          </div>

          {status === 'error' && (
            <p className="text-sm text-muted-foreground">
              You'll be redirected to the login page shortly.
            </p>
          )}
        </div>
      </div>
    </>
  );
};

export default AuthCallback;
