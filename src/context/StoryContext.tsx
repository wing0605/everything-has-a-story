import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  CreatorProfile,
  GitSyncStatus,
  LocalAccountSummary,
  LocalSaveStatus,
  StoryProject,
  StoryStyleMode,
  UniversalApiConfig,
  WritingPersona,
} from '../types/story';
import { DEFAULT_API_CONFIG, DEFAULT_PERSONA, DEFAULT_PROJECT, STYLE_MODES } from '../data/defaultData';

interface RegisterLocalParams {
  username: string;
  password: string;
  displayName?: string;
  defaultAuthorName?: string;
  defaultWeChatAccount?: string;
  preferredMode?: StoryStyleMode;
  migrateCurrentDrafts?: boolean;
}

interface LoginLocalParams {
  username: string;
  password: string;
  mergeGuestDrafts?: boolean;
}

interface UpdateLocalProfileParams {
  displayName?: string;
  defaultAuthorName?: string;
  defaultWeChatAccount?: string;
  preferredMode?: StoryStyleMode;
  githubRepoFullName?: string;
  currentPassword?: string;
  newPassword?: string;
}

interface StoryContextType {
  currentProject: StoryProject;
  projects: StoryProject[];
  activeStep: number;
  apiConfig: UniversalApiConfig;
  setApiConfig: (config: UniversalApiConfig) => void;
  setActiveStep: (step: number) => void;
  setStyleMode: (mode: StoryStyleMode) => void;
  updateProject: (updater: (prev: StoryProject) => StoryProject) => void;
  createNewProject: (
    title?: string,
    mode?: StoryStyleMode,
    initialPatch?: Partial<StoryProject>,
    initialStep?: number
  ) => void;
  switchProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  exportProjectJson: () => void;
  importProjectJson: (file: File) => Promise<boolean>;
  exportAllWorkspaceBackup: () => void;
  importAllWorkspaceBackup: (file: File) => Promise<{ ok: boolean; count: number; error?: string }>;
  mergePulledProjects: (pulled: StoryProject[]) => number;
  resetToDemo: () => void;
  // 100% Local Account & Disk Storage
  localAccount: CreatorProfile | null;
  localAuthReady: boolean;
  localAccountsList: LocalAccountSummary[];
  saveStatus: LocalSaveStatus;
  saveError: string;
  refreshLocalAccounts: () => Promise<void>;
  registerLocalAccount: (params: RegisterLocalParams) => Promise<CreatorProfile>;
  loginLocalAccount: (params: LoginLocalParams) => Promise<CreatorProfile>;
  logoutLocalAccount: () => Promise<void>;
  updateAccountProfile: (updates: UpdateLocalProfileParams) => Promise<CreatorProfile>;
  syncNowToLocalDisk: () => Promise<void>;
  // Beginner / Pro UX mode & Personal Writing Persona
  isProMode: boolean;
  setIsProMode: (val: boolean) => void;
  persona: WritingPersona;
  setPersona: (persona: WritingPersona) => void;
  // Local Git CLI Sync
  gitStatus: GitSyncStatus | null;
  selectedGitHubRepo: string;
  setSelectedGitHubRepo: (repoUrl: string) => void;
  refreshGitStatus: () => Promise<void>;
}

const STORAGE_KEY_GUEST_PROJECTS = 'wechat_story_workbench_projects_v1';
const STORAGE_KEY_CURRENT_ID = 'wechat_story_workbench_current_id_v1';
const STORAGE_KEY_API_CONFIG = 'wechat_story_workbench_api_config_v1';
const STORAGE_KEY_GITHUB_REPO = 'wechat_story_workbench_gh_repo_v1';
const STORAGE_KEY_PERSONA = 'wechat_story_workbench_persona_v1';
const STORAGE_KEY_PRO_MODE = 'wechat_story_workbench_pro_mode_v1';

const getAccountStorageKey = (uid: string) => `wechat_story_workbench_projects_acc_${uid}`;

const StoryContext = createContext<StoryContextType | null>(null);

function normalizeProject(proj: StoryProject): StoryProject {
  return {
    ...DEFAULT_PROJECT,
    ...proj,
    styleMode: proj.styleMode || 'urban_realism',
    updatedAtMs: proj.updatedAtMs || Date.now(),
    trendSource: {
      ...DEFAULT_PROJECT.trendSource,
      ...(proj.trendSource || {}),
    },
    adaptation: {
      ...DEFAULT_PROJECT.adaptation,
      ...(proj.adaptation || {}),
    },
    storyDraft: {
      ...DEFAULT_PROJECT.storyDraft,
      ...(proj.storyDraft || {}),
    },
    illustrations: Array.isArray(proj.illustrations) ? proj.illustrations : [],
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      ...(proj.layoutSettings || {}),
    },
  };
}

function mergeProjectLists(primaryList: StoryProject[], secondaryList: StoryProject[]): StoryProject[] {
  const map = new Map<string, StoryProject>();

  for (const item of primaryList) {
    if (item?.id) map.set(item.id, normalizeProject(item));
  }

  for (const item of secondaryList) {
    if (!item?.id) continue;
    const normIncoming = normalizeProject(item);
    const existing = map.get(normIncoming.id);
    if (!existing) {
      map.set(normIncoming.id, normIncoming);
      continue;
    }

    const incomingTime = normIncoming.updatedAtMs || 0;
    const existingTime = existing.updatedAtMs || 0;
    const winner = incomingTime >= existingTime ? normIncoming : existing;
    const loser = incomingTime >= existingTime ? existing : normIncoming;

    const mergedIllustrations = winner.illustrations.map((ill) => {
      if (ill.generatedImageUrl) return ill;
      const fallback = loser.illustrations?.find((l) => l.id === ill.id);
      return fallback?.generatedImageUrl ? { ...ill, generatedImageUrl: fallback.generatedImageUrl } : ill;
    });

    map.set(normIncoming.id, {
      ...winner,
      illustrations: mergedIllustrations,
    });
  }

  return Array.from(map.values()).sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

function readProjectsFromLocalStorage(key: string): StoryProject[] | null {
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeProject);
      }
    }
  } catch (e) {
    console.warn(`Failed reading projects from ${key}:`, e);
  }
  return null;
}

export const StoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<StoryProject[]>(() => {
    return readProjectsFromLocalStorage(STORAGE_KEY_GUEST_PROJECTS) || [normalizeProject(DEFAULT_PROJECT)];
  });

  const [currentId, setCurrentId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_KEY_CURRENT_ID);
      if (savedId) return savedId;
    } catch {}
    return DEFAULT_PROJECT.id;
  });

  const [apiConfig, setApiConfigState] = useState<UniversalApiConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_API_CONFIG);
      if (saved) {
        return { ...DEFAULT_API_CONFIG, ...JSON.parse(saved) };
      }
    } catch {}
    return DEFAULT_API_CONFIG;
  });

  const [activeStep, setActiveStepState] = useState<number>(() => {
    const current = projects.find((p) => p.id === currentId) || projects[0] || DEFAULT_PROJECT;
    return current.currentStep || 1;
  });

  // 100% Local Account & Disk Storage state (session token stays in React state memory only)
  const [localSessionToken, setLocalSessionToken] = useState<string>('');
  const [localAccount, setLocalAccount] = useState<CreatorProfile | null>(null);
  const [localAuthReady, setLocalAuthReady] = useState<boolean>(false);
  const [localAccountsList, setLocalAccountsList] = useState<LocalAccountSummary[]>([]);
  const [saveStatus, setSaveStatus] = useState<LocalSaveStatus>('browser-only');
  const [saveError, setSaveError] = useState<string>('');

  // Beginner vs Pro UX mode (default Beginner = false for zero-friction onboarding)
  const [isProMode, setIsProModeState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_PRO_MODE) === 'true';
    } catch {
      return false;
    }
  });

  const setIsProMode = (val: boolean) => {
    setIsProModeState(val);
    try {
      localStorage.setItem(STORAGE_KEY_PRO_MODE, String(val));
    } catch {}
  };

  // Personal Writing Persona (remembers identity, audience, tone)
  const [persona, setPersonaState] = useState<WritingPersona>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PERSONA);
      if (saved) return { ...DEFAULT_PERSONA, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_PERSONA;
  });

  const setPersona = (next: WritingPersona) => {
    setPersonaState(next);
    try {
      localStorage.setItem(STORAGE_KEY_PERSONA, JSON.stringify(next));
    } catch {}
  };

  // Local Git CLI status
  const [gitStatus, setGitStatus] = useState<GitSyncStatus | null>(null);
  const [selectedGitHubRepo, setSelectedGitHubRepoState] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_GITHUB_REPO) || '';
    } catch {
      return '';
    }
  });

  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const saveTimerRef = useRef<number | null>(null);
  const projectsRef = useRef<StoryProject[]>(projects);
  projectsRef.current = projects;
  const localSessionRef = useRef<string>(localSessionToken);
  localSessionRef.current = localSessionToken;
  const localAccountRef = useRef<CreatorProfile | null>(localAccount);
  localAccountRef.current = localAccount;

  const buildLocalHeaders = useCallback((overrideToken?: string, withJson = false): Record<string, string> => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (withJson) {
      headers['Content-Type'] = 'application/json';
    }
    const tok = overrideToken ?? localSessionRef.current;
    if (tok) {
      headers['X-Local-Session'] = tok;
    }
    return headers;
  }, []);

  const refreshLocalAccounts = useCallback(async () => {
    try {
      const res = await fetch('/api/local/accounts', { credentials: 'include' });
      const data = await res.json();
      if (data?.success && Array.isArray(data.accounts)) {
        setLocalAccountsList(data.accounts);
      }
    } catch (err) {
      console.warn('Failed to fetch local accounts list:', err);
    }
  }, []);

  const hydrateAccountStories = useCallback(
    async (account: CreatorProfile, overrideToken?: string, mergeGuestDrafts = false) => {
      setSaveStatus('saving');
      setSaveError('');
      try {
        const res = await fetch('/api/local/stories', {
          credentials: 'include',
          headers: buildLocalHeaders(overrideToken, false),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || '读取本地硬盘故事库失败');
        }

        const diskStories: StoryProject[] = Array.isArray(data.stories)
          ? data.stories.map(normalizeProject)
          : [];
        const cachedAccountStories = readProjectsFromLocalStorage(getAccountStorageKey(account.uid)) || [];
        const guestStories = mergeGuestDrafts
          ? readProjectsFromLocalStorage(STORAGE_KEY_GUEST_PROJECTS) || []
          : [];

        let merged = mergeProjectLists(diskStories, cachedAccountStories);
        if (guestStories.length > 0) {
          merged = mergeProjectLists(merged, guestStories);
        }
        if (merged.length === 0) {
          merged = [normalizeProject(DEFAULT_PROJECT)];
        }

        // Persist reconciled set back to disk if browser cache or guest drafts added items
        if (merged.length !== diskStories.length || mergeGuestDrafts || cachedAccountStories.length > 0) {
          const bulkRes = await fetch('/api/local/stories/bulk-sync', {
            method: 'POST',
            credentials: 'include',
            headers: buildLocalHeaders(overrideToken, true),
            body: JSON.stringify({ projects: merged.slice(0, 100) }),
          });
          const bulkData = await bulkRes.json();
          if (bulkRes.ok && bulkData?.success && Array.isArray(bulkData.stories) && bulkData.stories.length > 0) {
            merged = bulkData.stories.map(normalizeProject);
          }
        }

        setProjects(merged);
        setCurrentId((prev) => (merged.some((p) => p.id === prev) ? prev : merged[0].id));
        const activeProj = merged.find((p) => p.id === currentId) || merged[0];
        if (activeProj) {
          setActiveStepState(activeProj.currentStep || 1);
        }
        setSaveStatus('saved');
      } catch (err: any) {
        setSaveStatus('error');
        setSaveError(err?.message || '同步本地硬盘草稿失败');
      }
    },
    [buildLocalHeaders, currentId]
  );

  // Restore local session via HttpOnly cookie on boot
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshLocalAccounts();
      try {
        const res = await fetch('/api/local/me', { credentials: 'include' });
        const data = await res.json();
        if (cancelled) return;
        if (data?.authenticated && data?.user) {
          const acc: CreatorProfile = data.user;
          setLocalAccount(acc);
          localAccountRef.current = acc;
          if (acc.githubRepoFullName && !selectedGitHubRepo) {
            setSelectedGitHubRepoState(acc.githubRepoFullName);
          }
          await hydrateAccountStories(acc, undefined, false);
        } else {
          setLocalAccount(null);
          setSaveStatus('browser-only');
        }
      } catch {
        if (!cancelled) {
          setLocalAccount(null);
          setSaveStatus('browser-only');
        }
      } finally {
        if (!cancelled) setLocalAuthReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Browser localStorage persistence (isolated per signed-in local account or guest namespace)
  useEffect(() => {
    const key = localAccount ? getAccountStorageKey(localAccount.uid) : STORAGE_KEY_GUEST_PROJECTS;
    try {
      localStorage.setItem(key, JSON.stringify(projects));
    } catch (err) {
      console.warn('Failed to save to localStorage:', err);
    }
  }, [projects, localAccount]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CURRENT_ID, currentId);
    } catch {}
  }, [currentId]);

  // Debounced flush to local server JSON disk storage
  const flushDirtyToLocalDisk = useCallback(async () => {
    if (!localAccountRef.current) return;
    const ids = Array.from(dirtyIdsRef.current);
    if (ids.length === 0) return;

    setSaveStatus('saving');
    setSaveError('');
    try {
      for (const id of ids) {
        const proj = projectsRef.current.find((p) => p.id === id);
        if (proj) {
          const res = await fetch(`/api/local/stories/${encodeURIComponent(id)}`, {
            method: 'PUT',
            credentials: 'include',
            headers: buildLocalHeaders(undefined, true),
            body: JSON.stringify({ project: proj }),
          });
          const data = await res.json();
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || '写入本地硬盘失败');
          }
        }
        dirtyIdsRef.current.delete(id);
      }
      setSaveStatus('saved');
      refreshLocalAccounts();
    } catch (err: any) {
      setSaveStatus('error');
      setSaveError(err?.message || '写入本地硬盘失败');
    }
  }, [buildLocalHeaders, refreshLocalAccounts]);

  const scheduleLocalDiskSave = useCallback(
    (projectId: string) => {
      if (!localAccountRef.current) return;
      dirtyIdsRef.current.add(projectId);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        flushDirtyToLocalDisk();
      }, 800);
    },
    [flushDirtyToLocalDisk]
  );

  const registerLocalAccount = async (params: RegisterLocalParams): Promise<CreatorProfile> => {
    const initialProjects = params.migrateCurrentDrafts !== false ? projectsRef.current : [];
    const res = await fetch('/api/local/register', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        username: params.username,
        password: params.password,
        displayName: params.displayName,
        defaultAuthorName: params.defaultAuthorName,
        defaultWeChatAccount: params.defaultWeChatAccount,
        preferredMode: params.preferredMode,
        initialProjects,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.user) {
      throw new Error(data?.error || '创建本地账号失败');
    }

    const token = data.sessionToken || '';
    const user: CreatorProfile = data.user;
    setLocalSessionToken(token);
    localSessionRef.current = token;
    setLocalAccount(user);
    localAccountRef.current = user;

    await hydrateAccountStories(user, token, false);
    await refreshLocalAccounts();
    return user;
  };

  const loginLocalAccount = async (params: LoginLocalParams): Promise<CreatorProfile> => {
    const res = await fetch('/api/local/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        username: params.username,
        password: params.password,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.user) {
      throw new Error(data?.error || '登录失败，请检查账号或密码');
    }

    const token = data.sessionToken || '';
    const user: CreatorProfile = data.user;
    setLocalSessionToken(token);
    localSessionRef.current = token;
    setLocalAccount(user);
    localAccountRef.current = user;

    if (user.githubRepoFullName) {
      setSelectedGitHubRepoState(user.githubRepoFullName);
      try {
        localStorage.setItem(STORAGE_KEY_GITHUB_REPO, user.githubRepoFullName);
      } catch {}
    }

    await hydrateAccountStories(user, token, Boolean(params.mergeGuestDrafts));
    await refreshLocalAccounts();
    return user;
  };

  const logoutLocalAccount = async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (dirtyIdsRef.current.size > 0 && localAccountRef.current) {
      await flushDirtyToLocalDisk();
    }

    try {
      await fetch('/api/local/logout', {
        method: 'POST',
        credentials: 'include',
        headers: buildLocalHeaders(undefined, false),
      });
    } catch {}

    setLocalSessionToken('');
    localSessionRef.current = '';
    setLocalAccount(null);
    localAccountRef.current = null;
    setSaveStatus('browser-only');
    setSaveError('');

    const guestList =
      readProjectsFromLocalStorage(STORAGE_KEY_GUEST_PROJECTS) || [normalizeProject(DEFAULT_PROJECT)];
    setProjects(guestList);
    setCurrentId(guestList[0].id);
    setActiveStepState(guestList[0].currentStep || 1);
  };

  const updateAccountProfile = async (updates: UpdateLocalProfileParams): Promise<CreatorProfile> => {
    const res = await fetch('/api/local/profile', {
      method: 'PUT',
      credentials: 'include',
      headers: buildLocalHeaders(undefined, true),
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok || !data?.success || !data?.user) {
      throw new Error(data?.error || '更新本地账号资料失败');
    }
    setLocalAccount(data.user);
    localAccountRef.current = data.user;
    await refreshLocalAccounts();
    return data.user;
  };

  const syncNowToLocalDisk = async () => {
    if (!localAccountRef.current) return;
    setSaveStatus('saving');
    setSaveError('');
    try {
      const res = await fetch('/api/local/stories/bulk-sync', {
        method: 'POST',
        credentials: 'include',
        headers: buildLocalHeaders(undefined, true),
        body: JSON.stringify({ projects: projectsRef.current.slice(0, 100) }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '写入本地硬盘失败');
      }
      dirtyIdsRef.current.clear();
      setSaveStatus('saved');
      await refreshLocalAccounts();
    } catch (err: any) {
      setSaveStatus('error');
      setSaveError(err?.message || '同步到本地硬盘失败');
      throw err;
    }
  };

  const setSelectedGitHubRepo = useCallback(
    (repoFullName: string) => {
      setSelectedGitHubRepoState(repoFullName);
      try {
        localStorage.setItem(STORAGE_KEY_GITHUB_REPO, repoFullName);
      } catch {}
      if (localAccountRef.current) {
        fetch('/api/local/profile', {
          method: 'PUT',
          credentials: 'include',
          headers: buildLocalHeaders(undefined, true),
          body: JSON.stringify({ githubRepoFullName: repoFullName }),
        })
          .then((r) => r.json())
          .then((data) => {
            if (data?.success && data?.user) {
              setLocalAccount(data.user);
              localAccountRef.current = data.user;
            }
          })
          .catch((e) => console.warn('Could not save githubRepoFullName to local profile:', e));
      }
    },
    [buildLocalHeaders]
  );

  // Local Git CLI status check
  const refreshGitStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/git/status');
      const data: GitSyncStatus = await res.json();
      setGitStatus(data);
      if (data.remoteUrl) {
        setSelectedGitHubRepoState(data.remoteUrl);
        try {
          localStorage.setItem(STORAGE_KEY_GITHUB_REPO, data.remoteUrl);
        } catch {}
      }
    } catch (err) {
      console.warn('Failed to fetch Git status:', err);
    }
  }, []);

  useEffect(() => {
    refreshGitStatus();
  }, [refreshGitStatus]);

  const setApiConfig = (config: UniversalApiConfig) => {
    setApiConfigState(config);
    try {
      localStorage.setItem(STORAGE_KEY_API_CONFIG, JSON.stringify(config));
    } catch {}
  };

  const currentProject = projects.find((p) => p.id === currentId) || projects[0] || DEFAULT_PROJECT;

  const updateProject = (updater: (prev: StoryProject) => StoryProject) => {
    const nowMs = Date.now();
    const label = new Date(nowMs).toLocaleDateString('zh-CN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    setProjects((prevProjects) => {
      return prevProjects.map((proj) => {
        if (proj.id === currentId) {
          const updated = updater(proj);
          return {
            ...updated,
            updatedAt: label,
            updatedAtMs: nowMs,
          };
        }
        return proj;
      });
    });
    scheduleLocalDiskSave(currentId);
  };

  const setActiveStep = (step: number) => {
    setActiveStepState(step);
    updateProject((prev) => ({ ...prev, currentStep: step }));
  };

  const setStyleMode = (mode: StoryStyleMode) => {
    const modeMeta = STYLE_MODES[mode];
    updateProject((prev) => ({
      ...prev,
      styleMode: mode,
      trendSource: {
        ...prev.trendSource,
        category: modeMeta.categories[0]?.id || 'social',
      },
    }));
  };

  const createNewProject = (
    customTitle?: string,
    mode?: StoryStyleMode,
    initialPatch?: Partial<StoryProject>,
    initialStep?: number
  ) => {
    const targetMode: StoryStyleMode =
      mode || localAccount?.preferredMode || currentProject.styleMode || 'urban_realism';
    const modeMeta = STYLE_MODES[targetMode];
    const nowMs = Date.now();
    const targetStep = initialStep || initialPatch?.currentStep || 1;
    const newProj: StoryProject = {
      ...DEFAULT_PROJECT,
      id: `project-${nowMs}`,
      title:
        customTitle ||
        `新建${modeMeta.shortLabel}草稿 ${new Date(nowMs).toLocaleDateString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
        })}`,
      updatedAt: new Date(nowMs).toLocaleDateString('zh-CN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      updatedAtMs: nowMs,
      currentStep: targetStep,
      styleMode: targetMode,
      trendSource: {
        mode: 'search',
        category: modeMeta.categories[0]?.id || 'social',
        selectedTrend: undefined,
        manualText: '',
        ...(initialPatch?.trendSource || {}),
      },
      adaptation: {
        selectedAngle: undefined,
        allAngles: [],
        ...(initialPatch?.adaptation || {}),
      },
      storyDraft: {
        title: customTitle || `未命名${modeMeta.shortLabel}`,
        protagonist: '',
        outline: [],
        content: '',
        wordCount: 0,
        readingTimeMinutes: 0,
        ...(initialPatch?.storyDraft || {}),
      },
      illustrations: initialPatch?.illustrations || [],
      layoutSettings: {
        ...DEFAULT_PROJECT.layoutSettings,
        authorName: localAccount?.defaultAuthorName || DEFAULT_PROJECT.layoutSettings.authorName,
        accountName: localAccount?.defaultWeChatAccount || DEFAULT_PROJECT.layoutSettings.accountName,
        ...(initialPatch?.layoutSettings || {}),
      },
      publishAudit: initialPatch?.publishAudit,
      wechatDraft: initialPatch?.wechatDraft,
      postPublishReview: initialPatch?.postPublishReview,
    };

    setProjects((prev) => [newProj, ...prev]);
    setCurrentId(newProj.id);
    setActiveStepState(targetStep);
    scheduleLocalDiskSave(newProj.id);
  };

  const switchProject = (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (target) {
      setCurrentId(target.id);
      setActiveStepState(target.currentStep || 1);
    }
  };

  const deleteProject = (projectId: string) => {
    if (localAccountRef.current) {
      fetch(`/api/local/stories/${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildLocalHeaders(undefined, false),
      }).catch((e) => console.warn('Local disk delete warning:', e));
    }

    if (projects.length <= 1) {
      resetToDemo();
      return;
    }
    const filtered = projects.filter((p) => p.id !== projectId);
    setProjects(filtered);
    if (currentId === projectId) {
      setCurrentId(filtered[0].id);
      setActiveStepState(filtered[0].currentStep || 1);
    }
  };

  const resetToDemo = () => {
    const demo = normalizeProject(DEFAULT_PROJECT);
    setProjects([demo]);
    setCurrentId(demo.id);
    setActiveStepState(1);
    scheduleLocalDiskSave(demo.id);
  };

  const exportProjectJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(currentProject, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `${currentProject.title || 'story-project'}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const importProjectJson = async (file: File): Promise<boolean> => {
    try {
      const text = await file.text();
      const parsed = normalizeProject(JSON.parse(text));
      if (parsed && parsed.id && parsed.storyDraft) {
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === parsed.id);
          if (exists) {
            return prev.map((p) => (p.id === parsed.id ? parsed : p));
          }
          return [parsed, ...prev];
        });
        setCurrentId(parsed.id);
        setActiveStepState(parsed.currentStep || 1);
        scheduleLocalDiskSave(parsed.id);
        return true;
      }
      return false;
    } catch (e) {
      console.error('Import failed:', e);
      return false;
    }
  };

  const exportAllWorkspaceBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: localAccount?.username || 'local-browser',
      projects: projectsRef.current,
    };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    const dateTag = new Date().toISOString().slice(0, 10);
    a.setAttribute('download', `story-workbench-backup-${localAccount?.username || 'local'}-${dateTag}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const importAllWorkspaceBackup = async (
    file: File
  ): Promise<{ ok: boolean; count: number; error?: string }> => {
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const listRaw: any[] = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.projects)
        ? raw.projects
        : raw?.id && raw?.storyDraft
        ? [raw]
        : [];
      const normalized = listRaw.filter((p) => p?.id && p?.storyDraft).map(normalizeProject);
      if (normalized.length === 0) {
        return { ok: false, count: 0, error: '未识别到有效的工作台草稿数据' };
      }

      const nextMerged = mergeProjectLists(projectsRef.current, normalized);
      setProjects(nextMerged);
      setCurrentId(normalized[0].id);
      setActiveStepState(normalized[0].currentStep || 1);

      if (localAccountRef.current) {
        normalized.forEach((p) => dirtyIdsRef.current.add(p.id));
        await flushDirtyToLocalDisk();
      }
      return { ok: true, count: normalized.length };
    } catch (err: any) {
      return { ok: false, count: 0, error: err?.message || '解析备份文件失败' };
    }
  };

  const mergePulledProjects = (pulled: StoryProject[]): number => {
    const normalized = pulled.filter((p) => p?.id && p?.storyDraft).map(normalizeProject);
    if (normalized.length === 0) return 0;

    setProjects((prev) => mergeProjectLists(prev, normalized));
    normalized.forEach((p) => scheduleLocalDiskSave(p.id));
    return normalized.length;
  };

  return (
    <StoryContext.Provider
      value={{
        currentProject,
        projects,
        activeStep,
        apiConfig,
        setApiConfig,
        setActiveStep,
        setStyleMode,
        updateProject,
        createNewProject,
        switchProject,
        deleteProject,
        exportProjectJson,
        importProjectJson,
        exportAllWorkspaceBackup,
        importAllWorkspaceBackup,
        mergePulledProjects,
        resetToDemo,
        localAccount,
        localAuthReady,
        localAccountsList,
        saveStatus,
        saveError,
        refreshLocalAccounts,
        registerLocalAccount,
        loginLocalAccount,
        logoutLocalAccount,
        updateAccountProfile,
        syncNowToLocalDisk,
        isProMode,
        setIsProMode,
        persona,
        setPersona,
        gitStatus,
        selectedGitHubRepo,
        setSelectedGitHubRepo,
        refreshGitStatus,
      }}
    >
      {children}
    </StoryContext.Provider>
  );
};

export const useStory = () => {
  const ctx = useContext(StoryContext);
  if (!ctx) throw new Error('useStory must be used within a StoryProvider');
  return ctx;
};
