import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Founders said the core tools looked machine-made. These rules keep the
// rebuilt tool screens calm: one plain title, no glow or gradient, no badge on
// every line, and copy without internal jargon. Each tool still has its own
// identity: a colour token and a static wallpaper that depicts what it does.
// Files are added here as each tool is rebuilt (PMF Lab first, then Traction
// Engine, then GTM Strategist).
const CALM_FILES = [
  'src/components/tool-shell/ToolPageShell.tsx',
  'src/components/tool-shell/NextStepCard.tsx',
  'src/components/tool-shell/ToolStepper.tsx',
  'src/components/tool-shell/ToolEmptyState.tsx',
  'src/pages/PMFLabPage.tsx',
  'src/components/pmf/lab/shared.tsx',
  'src/components/pmf/lab/PmfSetupForm.tsx',
  'src/components/pmf/lab/InvitationComposer.tsx',
  'src/components/pmf/lab/ConversationForm.tsx',
  'src/components/pmf/lab/NextConversation.tsx',
  'src/components/pmf/lab/FindingsReview.tsx',
  'src/components/pmf/lab/Standing.tsx',
  'src/components/pmf/lab/Learned.tsx',
  'src/components/pmf/lab/AddPeople.tsx',
  'src/components/pmf/lab/FindPeople.tsx',
  'src/components/pmf/PMFSurveyStep.tsx',
  'src/pages/pmf/PMFSurveyPage.tsx',
  // Tool wallpapers are allowed, but they are held to the same no-glow rules.
  'src/components/wallpapers/PMFLabWallpaper.tsx',
  'src/pages/TractionEnginePage.tsx',
  'src/components/traction/TractionExperimentCard.tsx',
  'src/components/traction/TractionRetentionCard.tsx',
  'src/components/wallpapers/TractionLogbookWallpaper.tsx',
  'src/pages/GTMStrategistPage.tsx',
  'src/components/gtm/GTMWorkspace.tsx',
  'src/components/gtm/GTMThisWeek.tsx',
  'src/components/gtm/GTMQuickLog.tsx',
  'src/components/tool-shell/ToolProjectContext.tsx',
  'src/components/gtm/GTMPlayCard.tsx',
  'src/components/gtm/GTMReviewPanel.tsx',
  'src/components/gtm/GTMDraftsPanel.tsx',
  'src/components/gtm/GTMCompetitorsPanel.tsx',
  'src/components/gtm/GTMAnalysisLoader.tsx',
  'src/components/gtm/GTMWorkspaceIntake.tsx',
  'src/components/wallpapers/GTMRouteWallpaper.tsx',
  'src/pages/demo-studio/ProjectsDashboardPage.tsx',
  'src/pages/demo-studio/ProjectOverviewPage.tsx',
  'src/pages/demo-studio/DemoEditorPage.tsx',
  'src/pages/demo-studio/DemoBriefPage.tsx',
  'src/components/demo-studio/editor/HotspotInspector.tsx',
  'src/components/demo-studio/editor/HotspotCanvas.tsx',
  'src/components/demo-studio/DemoDistributionPanel.tsx',
  'src/components/demo-studio/analytics/DemoAnalyticsPanel.tsx',
  'src/components/demo-studio/analytics/DemoLeadsPanel.tsx',
  'src/pages/demo-studio/DemoAnalyticsPage.tsx',
  'src/components/wallpapers/DemoStoryboardWallpaper.tsx',
  'src/pages/AppBuilderPage.tsx',
  'src/components/mvp-builder/MVPBuilder.tsx',
  'src/components/mvp-builder/MVPBuilderHeader.tsx',
  'src/components/mvp-builder/MVPBuilderChat.tsx',
  'src/components/mvp-builder/MVPMessageItem.tsx',
  'src/components/mvp-builder/MVPBuilderPreview.tsx',
  'src/components/mvp-builder/MVPBuilderCodePanel.tsx',
  'src/components/mvp-builder/MVPBuilderIntegrationPanel.tsx',
  'src/components/mvp-builder/MVPBuilderPublishPanel.tsx',
  'src/components/mvp-builder/MVPBuilderDomainPanel.tsx',
  'src/components/wallpapers/MVPBlueprintWallpaper.tsx',
  'src/components/mvp-builder/MVPBuilderLeadsPanel.tsx',
  'src/components/mvp-builder/MVPBuilderPublishCheckDialog.tsx',
];

const VISUAL_RULES: Array<[RegExp, string]> = [
  [/takeover-gradient|bg-gradient-to|radial-gradient/, 'gradient'],
  // The old glowing backdrops; each tool now gets a quiet wallpaper of its own.
  [/GTMStrategistWallpaper|TractionEngineWallpaper/, 'legacy glow wallpaper'],
  [/\bSparkles\b/, 'Sparkles icon'],
  [/uppercase tracking-/, 'uppercase eyebrow label'],
  [/blur-3xl|animation: 'spin/, 'glow or spinning backdrop'],
  [/\b(?:text|bg|border)-(?:gray|slate|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/, 'raw palette colour'],
];

const COPY_RULES: Array<[RegExp, string]> = [
  [/\bcanonical\b/i, 'jargon: canonical'],
  [/\bdeterministic\b/i, 'jargon: deterministic'],
  // Object keys such as `provenance:` are data, not copy.
  [/\bprovenance\b(?!\s*:)/i, 'jargon: provenance'],
  [/\bauditable\b/i, 'jargon: auditable'],
  [/×0\.\d+/, 'signal weight shown to users'],
  [/[—–]/, 'em or en dash'],
];

const withoutComments = (source: string) => source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/^\s*\/\/.*$/gm, '');

test('rebuilt tool screens follow the calm visual rules', () => {
  const problems: string[] = [];
  for (const file of CALM_FILES) {
    const source = withoutComments(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    for (const [rule, label] of VISUAL_RULES) if (rule.test(source)) problems.push(`${file}: ${label}`);
  }
  assert.deepEqual(problems, []);
});

test('rebuilt tool screens use plain founder language', () => {
  const problems: string[] = [];
  for (const file of CALM_FILES) {
    const source = withoutComments(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    for (const [rule, label] of COPY_RULES) {
      const match = source.match(rule);
      if (match) problems.push(`${file}: ${label} ("${source.slice(Math.max(0, match.index! - 30), match.index! + 30).replace(/\s+/g, ' ')}")`);
    }
  }
  assert.deepEqual(problems, []);
});

test('the PMF Lab page shows one next conversation in its own colour', () => {
  const page = readFileSync(new URL('../src/pages/PMFLabPage.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(page, /theme="pmf"/);
  assert.match(page, /wallpaper=\{<PMFLabWallpaper \/>\}/);
  assert.match(css, /\.tool-theme-pmf \{[\s\S]*--primary: var\(--tool-pmf\)/);
  assert.equal(page.match(/<NextConversation\b/g)?.length, 1);
  assert.doesNotMatch(page, /<NextStepCard\b|score/i);
});
