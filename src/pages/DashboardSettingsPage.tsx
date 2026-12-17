import { Link } from 'react-router-dom';
import { ArrowRight, Cookie, LockKeyhole, Settings, Trash2, UserRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BillingSettingsCard } from '@/components/settings/BillingSettingsCard';
import { useAuth } from '@/contexts/AuthContext';
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent';
import { openCookieSettings } from '@/lib/consent';

const DashboardSettingsPage = () => {
  const { user } = useAuth();
  const consent = useAnalyticsConsent();

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground">Manage your profile, plan and billing, account security and cookie choice.</p>
          </div>
        </div>
      </header>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="border-border/60 bg-card/80 backdrop-blur-sm md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <UserRound className="h-5 w-5 text-primary" aria-hidden="true" />
              Profile settings
            </CardTitle>
            <CardDescription>Update your profile details, photo, links, and preferences.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full justify-between">
              <Link to="/account">
                Open profile settings
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <BillingSettingsCard />

        <Card className="border-primary/25 bg-card/80 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <LockKeyhole className="h-5 w-5 text-primary" aria-hidden="true" />
              Password & security
            </CardTitle>
            <CardDescription>
              Verify your current password and choose a new one for {user?.email || 'your account'}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full justify-between">
              <Link to="/settings/security">
                Change password
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/80 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <Cookie className="h-5 w-5 text-primary" aria-hidden="true" />
              Cookie settings
            </CardTitle>
            <CardDescription>
              Analytics cookies are {consent === 'granted' ? 'allowed' : consent === 'denied' ? 'rejected' : 'not chosen yet'}.
              With them, we learn which sections help founders and how long they spend there.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={openCookieSettings} className="w-full justify-between">
              Change cookie settings
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </CardContent>
        </Card>

        <Card className="border-destructive/35 bg-destructive/5 md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl text-destructive">
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              Delete account
            </CardTitle>
            <CardDescription>
              Permanently remove your account, profile, projects, files, and access to Creatives Takeover.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="destructive" className="w-full justify-between sm:w-auto">
              <Link to="/settings/delete-account">
                Review account deletion
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DashboardSettingsPage;
