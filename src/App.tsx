import React, { useState, useEffect } from 'react';
import { StoryProvider, useStory } from './context/StoryContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { DraftDrawer } from './components/layout/DraftDrawer';
import { ApiConfigModal } from './components/layout/ApiConfigModal';
import { AccountModal } from './components/layout/AccountModal';
import { GitHubSyncModal } from './components/layout/GitHubSyncModal';
import { Module1TrendHunter } from './components/modules/Module1TrendHunter';
import { Module2StoryWriter } from './components/modules/Module2StoryWriter';
import { Module3IllustrationStudio } from './components/modules/Module3IllustrationStudio';
import { Module4WeChatStyler } from './components/modules/Module4WeChatStyler';
import { Module5PublishChecklist } from './components/modules/Module5PublishChecklist';

const WorkbenchContent: React.FC = () => {
  const { activeStep, setActiveStep, currentProject } = useStory();
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const [isApiConfigOpen, setIsApiConfigOpen] = useState(false);
  const [isGitHubSyncOpen, setIsGitHubSyncOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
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

  const mobileSteps = [
    { step: 1, label: '01 热点' },
    { step: 2, label: '02 写作' },
    { step: 3, label: '03 配图' },
    { step: 4, label: '04 排版' },
    { step: 5, label: '05 发布' },
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col font-sans transition-colors">
      <Header
        onToggleDrafts={() => setIsDraftsOpen(true)}
        onOpenApiConfig={() => setIsApiConfigOpen(true)}
        onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
        onOpenAccount={() => setIsAccountOpen(true)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      {/* Mobile step bar */}
      <div className="lg:hidden flex items-center gap-1 px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto shrink-0">
        {mobileSteps.map((s) => (
          <button
            key={s.step}
            onClick={() => setActiveStep(s.step)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              activeStep === s.step
                ? 'bg-amber-600 text-white font-semibold'
                : 'text-stone-600 dark:text-stone-400 bg-stone-100 dark:bg-stone-800'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <main className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-3 lg:py-4 flex flex-col lg:flex-row gap-4 lg:overflow-hidden">
        <div className="hidden lg:block lg:h-full shrink-0">
          <Sidebar
            onOpenApiConfig={() => setIsApiConfigOpen(true)}
            onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
          />
        </div>

        <div className="flex-1 w-full min-w-0 min-h-0 lg:h-full lg:overflow-hidden flex flex-col">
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
            <Module4WeChatStyler key={`m4-${currentProject.id}`} />
          )}
          {activeStep === 5 && (
            <Module5PublishChecklist
              key={`m5-${currentProject.id}`}
              onOpenGitHubSync={() => setIsGitHubSyncOpen(true)}
            />
          )}
        </div>
      </main>

      <DraftDrawer isOpen={isDraftsOpen} onClose={() => setIsDraftsOpen(false)} />
      <ApiConfigModal isOpen={isApiConfigOpen} onClose={() => setIsApiConfigOpen(false)} />
      <GitHubSyncModal isOpen={isGitHubSyncOpen} onClose={() => setIsGitHubSyncOpen(false)} />
      <AccountModal isOpen={isAccountOpen} onClose={() => setIsAccountOpen(false)} />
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
