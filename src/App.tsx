import React, { useState, useEffect } from 'react';
import { StoryProvider, useStory } from './context/StoryContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { DraftDrawer } from './components/layout/DraftDrawer';
import { ApiConfigModal } from './components/layout/ApiConfigModal';
import { GitHubSyncModal } from './components/layout/GitHubSyncModal';
import { QuickDraftModal } from './components/layout/QuickDraftModal';
import { OnboardingModal } from './components/layout/OnboardingModal';
import { PersonaModal } from './components/layout/PersonaModal';
import { WeChatDraftPushModal } from './components/layout/WeChatDraftPushModal';
import { UsageStatsModal } from './components/layout/UsageStatsModal';
import { DocumentImportModal } from './components/layout/DocumentImportModal';
import { OnlineUpdateModal } from './components/layout/OnlineUpdateModal';
import { Module1TrendHunter } from './components/modules/Module1TrendHunter';
import { Module2StoryWriter } from './components/modules/Module2StoryWriter';
import { Module3IllustrationStudio } from './components/modules/Module3IllustrationStudio';
import { Module4WeChatStyler } from './components/modules/Module4WeChatStyler';
import { Module5PublishChecklist } from './components/modules/Module5PublishChecklist';

const WorkbenchContent: React.FC = () => {
  const { activeStep, setActiveStep, currentProject, apiConfig } = useStory();
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const [isApiConfigOpen, setIsApiConfigOpen] = useState(false);
  const [isGitHubSyncOpen, setIsGitHubSyncOpen] = useState(false);
  const [isQuickDraftOpen, setIsQuickDraftOpen] = useState(false);
  const [isImportDocOpen, setIsImportDocOpen] = useState(false);
  const [isPersonaOpen, setIsPersonaOpen] = useState(false);
  const [isWeChatPushOpen, setIsWeChatPushOpen] = useState(false);
  const [isUsageOpen, setIsUsageOpen] = useState(false);
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const [availableUpdateVersion, setAvailableUpdateVersion] = useState<string | null>(null);
  const [isSidebarDrawerOpen, setIsSidebarDrawerOpen] = useState(false);
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(() => {
    try {
      const dismissed = localStorage.getItem('onboarding_dismissed_v1') === 'true';
      return !dismissed && !apiConfig.apiKey;
    } catch {
      return false;
    }
  });
  const [isDark, setIsDark] = useState(() => {
    return localStorage.getItem('theme_preference') === 'dark';
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme_preference', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme_preference', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    const handleOpenUpdate = () => setIsUpdateOpen(true);
    window.addEventListener('open-online-update', handleOpenUpdate);

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const infoRes = await fetch('/api/updater/info');
        const info = await infoRes.json();
        if (cancelled || !infoRes.ok || !info?.success || !info.repo) return;
        const checkRes = await fetch('/api/updater/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const check = await checkRes.json();
        if (!cancelled && checkRes.ok && check?.success) {
          setAvailableUpdateVersion(check.hasUpdate ? check.latestVersion : null);
        }
      } catch {
        // Silent background check; ignore offline or rate-limit errors
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('open-online-update', handleOpenUpdate);
    };
  }, []);

  const handleToggleSidebar = () => {
    if (window.innerWidth >= 1280) {
      setIsDesktopSidebarCollapsed((prev) => !prev);
    } else {
      setIsSidebarDrawerOpen((prev) => !prev);
    }
  };

  const mobileSteps = [
    { step: 1, label: '01 选题' },
    { step: 2, label: '02 成稿' },
    { step: 3, label: '03 配图' },
    { step: 4, label: '04 排版' },
    { step: 5, label: '05 发布' },
  ];

  return (
    <div className="min-h-screen desk:h-screen desk:overflow-hidden bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col font-sans transition-colors overflow-x-clip">
      <Header
        onToggleSidebar={handleToggleSidebar}
        isSidebarCollapsed={isDesktopSidebarCollapsed}
        onToggleDrafts={() => setIsDraftsOpen(true)}
        onOpenApiConfig={() => setIsApiConfigOpen(true)}
        onOpenUsage={() => setIsUsageOpen(true)}
        onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
        onOpenQuickDraft={() => setIsQuickDraftOpen(true)}
        onOpenImportDoc={() => setIsImportDocOpen(true)}
        onOpenUpdate={() => setIsUpdateOpen(true)}
        availableUpdateVersion={availableUpdateVersion}
        onOpenOnboarding={() => setIsOnboardingOpen(true)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      {/* Compact step bar shown whenever window width < 1280px (including split-screen / tiled windows) */}
      <div className="xl:hidden flex items-center gap-1 px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto shrink-0">
        {mobileSteps.map((s) => (
          <button
            key={s.step}
            onClick={() => setActiveStep(s.step)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeStep === s.step
                ? 'bg-amber-600 text-white font-semibold'
                : 'text-stone-600 dark:text-stone-400 bg-stone-100 dark:bg-stone-800 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Slide-over Sidebar Drawer for narrower / split-screen windows (< 1280px) */}
      {isSidebarDrawerOpen && (
        <div
          className="xl:hidden fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[2px] flex"
          onClick={() => setIsSidebarDrawerOpen(false)}
        >
          <div
            className="w-[280px] max-w-[85vw] h-full bg-stone-50 dark:bg-stone-950 border-r border-stone-200 dark:border-stone-800 p-3 overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar
              onOpenApiConfig={() => {
                setIsSidebarDrawerOpen(false);
                setIsApiConfigOpen(true);
              }}
              onOpenUsage={() => {
                setIsSidebarDrawerOpen(false);
                setIsUsageOpen(true);
              }}
              onOpenGitHubSync={() => {
                setIsSidebarDrawerOpen(false);
                setIsGitHubSyncOpen(true);
              }}
              onOpenPersona={() => {
                setIsSidebarDrawerOpen(false);
                setIsPersonaOpen(true);
              }}
              onOpenWeChatPush={() => {
                setIsSidebarDrawerOpen(false);
                setIsWeChatPushOpen(true);
              }}
              onOpenImportDoc={() => {
                setIsSidebarDrawerOpen(false);
                setIsImportDocOpen(true);
              }}
              onOpenUpdate={() => {
                setIsSidebarDrawerOpen(false);
                setIsUpdateOpen(true);
              }}
              availableUpdateVersion={availableUpdateVersion}
            />
          </div>
        </div>
      )}

      <main className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-3 desk:py-4 flex flex-col xl:flex-row gap-4 desk:overflow-hidden">
        {!isDesktopSidebarCollapsed && (
          <div className="hidden xl:block desk:h-full shrink-0">
            <Sidebar
              onOpenApiConfig={() => setIsApiConfigOpen(true)}
              onOpenUsage={() => setIsUsageOpen(true)}
              onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
              onOpenPersona={() => setIsPersonaOpen(true)}
              onOpenWeChatPush={() => setIsWeChatPushOpen(true)}
              onOpenImportDoc={() => setIsImportDocOpen(true)}
              onOpenUpdate={() => setIsUpdateOpen(true)}
              availableUpdateVersion={availableUpdateVersion}
            />
          </div>
        )}

        <div className="flex-1 w-full min-w-0 min-h-0 desk:h-full desk:overflow-hidden flex flex-col">
          {activeStep === 1 && (
            <Module1TrendHunter
              key={`m1-${currentProject.id}`}
              onOpenApiConfig={() => setIsApiConfigOpen(true)}
            />
          )}
          {activeStep === 2 && (
            <Module2StoryWriter key={`m2-${currentProject.id}`} />
          )}
          {activeStep === 3 && (
            <Module3IllustrationStudio
              key={`m3-${currentProject.id}`}
              onOpenApiConfig={() => setIsApiConfigOpen(true)}
            />
          )}
          {activeStep === 4 && (
            <Module4WeChatStyler
              key={`m4-${currentProject.id}`}
              onOpenWeChatPush={() => setIsWeChatPushOpen(true)}
            />
          )}
          {activeStep === 5 && (
            <Module5PublishChecklist
              key={`m5-${currentProject.id}`}
              onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
              onOpenWeChatPush={() => setIsWeChatPushOpen(true)}
            />
          )}
        </div>
      </main>

      <DraftDrawer isOpen={isDraftsOpen} onClose={() => setIsDraftsOpen(false)} />
      <ApiConfigModal isOpen={isApiConfigOpen} onClose={() => setIsApiConfigOpen(false)} />
      <GitHubSyncModal isOpen={isGitHubSyncOpen} onClose={() => setIsGitHubSyncOpen(false)} />
      <QuickDraftModal
        isOpen={isQuickDraftOpen}
        onClose={() => setIsQuickDraftOpen(false)}
        onOpenApiConfig={() => setIsApiConfigOpen(true)}
      />
      <DocumentImportModal
        isOpen={isImportDocOpen}
        onClose={() => setIsImportDocOpen(false)}
        onOpenWeChatPush={() => setIsWeChatPushOpen(true)}
      />
      <PersonaModal isOpen={isPersonaOpen} onClose={() => setIsPersonaOpen(false)} />
      <WeChatDraftPushModal
        isOpen={isWeChatPushOpen}
        onClose={() => setIsWeChatPushOpen(false)}
        onSwitchToManualCopy={() => setActiveStep(5)}
      />
      <UsageStatsModal
        isOpen={isUsageOpen}
        onClose={() => setIsUsageOpen(false)}
        onOpenApiConfig={() => setIsApiConfigOpen(true)}
      />
      <OnlineUpdateModal
        isOpen={isUpdateOpen}
        onClose={() => setIsUpdateOpen(false)}
        onUpdateFound={setAvailableUpdateVersion}
      />
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={(dontShow) => {
          if (dontShow) {
            try {
              localStorage.setItem('onboarding_dismissed_v1', 'true');
            } catch {}
          }
          setIsOnboardingOpen(false);
        }}
        onOpenApiConfig={() => setIsApiConfigOpen(true)}
        onOpenQuickDraft={() => setIsQuickDraftOpen(true)}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoryProvider>
        <WorkbenchContent />
      </StoryProvider>
    </ErrorBoundary>
  );
}
