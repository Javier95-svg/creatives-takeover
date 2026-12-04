# Production activation correction

Supersedes the PostHog activation instructions in founder-guide-release.md.
The owner requested Guided Journey live for signed-in users. It is enabled by
default after authentication resolves, independently of analytics consent or
availability. Marketing, onboarding and route exclusions are unchanged.

2026-12-03: the old signed-in top navbar (MemberNavigation) was removed and the
VITE_GUIDED_JOURNEY_ENABLED rollback switch with it. Every signed-in route now
renders inside the workspace frame unless src/lib/workspacePolicy.ts lists it as
an exception (sign-in and onboarding flows, published outputs, the platform
tour). Rolling back means reverting that commit; no database rollback is needed.
Both Pulse migrations and chatbot-streaming v1136 have been verified deployed.
Authenticated chat, isolation and billing acceptance remain separate checks.
