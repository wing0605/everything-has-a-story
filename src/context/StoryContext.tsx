import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  GitSyncStatus,
  LocalSaveStatus,
  StoryProject,
  StoryStyleMode,
  UniversalApiConfig,
  WritingPersona,
} from '../types/story';
import { DEFAULT_API_CONFIG, DEFAULT_PERSONA, DEFAULT_PROJECT, STYLE_MODES } from '../data/defaultData';
import { isPublishAuditStale } from '../utils/publishAuditSync';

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
  // Direct local disk persistence status
  saveStatus: LocalSaveStatus;
  saveError: string;
  syncNowToLocalDisk: () => Promise<void>;
  flushPendingSave: () => Promise<void>;
  getLatestCurrentProject: () => StoryProject;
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

const STORAGE_KEY_PROJECTS = 'wechat_story_workbench_projects_v1';
const STORAGE_KEY_CURRENT_ID = 'wechat_story_workbench_current_id_v1';
const STORAGE_KEY_API_CONFIG = 'wechat_story_workbench_api_config_v1';
const STORAGE_KEY_GITHUB_REPO = 'wechat_story_workbench_gh_repo_v1';
const STORAGE_KEY_PERSONA = 'wechat_story_workbench_persona_v1';
const STORAGE_KEY_PRO_MODE = 'wechat_story_workbench_pro_mode_v1';

const StoryContext = createContext<StoryContextType | null>(null);

function normalizeProject(proj: StoryProject): StoryProject {
  const mergedDraft = {
    ...DEFAULT_PROJECT.storyDraft,
    ...(proj.storyDraft || {}),
  };
  const resolvedTitle = mergedDraft.title || proj.title || '';
  const resolvedContent = mergedDraft.content || '';
  // Never leak DEFAULT_PROJECT's demo publishAudit onto user projects that cleared/omitted publishAudit
  let resolvedAudit =
    proj.id === DEFAULT_PROJECT.id
      ? proj.publishAudit ?? DEFAULT_PROJECT.publishAudit
      : proj.publishAudit;

  if (resolvedAudit && isPublishAuditStale(resolvedAudit, resolvedTitle, resolvedContent)) {
    resolvedAudit = undefined;
  }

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
    storyDraft: mergedDraft,
    illustrations: Array.isArray(proj.illustrations) ? proj.illustrations : [],
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      ...(proj.layoutSettings || {}),
    },
    publishAudit: resolvedAudit,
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

function readPersonaFromLocalStorage(): WritingPersona {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_PERSONA);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_PERSONA, ...parsed };
      }
    }
  } catch {}
  return DEFAULT_PERSONA;
}

export const StoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<StoryProject[]>(() => {
    return readProjectsFromLocalStorage(STORAGE_KEY_PROJECTS) || [normalizeProject(DEFAULT_PROJECT)];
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

  const [saveStatus, setSaveStatus] = useState<LocalSaveStatus>('browser-only');
  const [saveError, setSaveError] = useState<string>('');

  // Beginner vs Pro UX mode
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

  // Personal Writing Persona (auto-persisted to both localStorage and local disk)
  const [persona, setPersonaState] = useState<WritingPersona>(readPersonaFromLocalStorage);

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
  const currentIdRef = useRef<string>(currentId);
  currentIdRef.current = currentId;

  // Auto-heal stale currentId if it ever drifts out of projects
  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === currentId)) {
      const healedId = projects[0].id;
      currentIdRef.current = healedId;
      setCurrentId(healedId);
    }
  }, [projects, currentId]);

  const setPersona = useCallback((next: WritingPersona) => {
    setPersonaState(next);
    try {
      localStorage.setItem(STORAGE_KEY_PERSONA, JSON.stringify(next));
    } catch {}

    fetch('/api/local/persona', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: next }),
    }).catch((e) => console.warn('Could not save persona to local disk:', e));
  }, []);

  // Hydrate personal stories & writing persona straight from local disk on boot (zero login needed)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/local/stories');
        const data = await res.json();
        if (cancelled || !res.ok || !data?.success) return;

        const diskStories: StoryProject[] = Array.isArray(data.stories)
          ? data.stories.map(normalizeProject)
          : [];

        const mergePreservingLiveDirty = (liveList: StoryProject[], incomingDisk: StoryProject[]): StoryProject[] => {
          const baseMerged = mergeProjectLists(incomingDisk, liveList);
          if (dirtyIdsRef.current.size === 0) return baseMerged;
          const liveById = new Map(liveList.map((p) => [p.id, p]));
          return baseMerged.map((proj) =>
            dirtyIdsRef.current.has(proj.id) && liveById.has(proj.id) ? liveById.get(proj.id)! : proj
          );
        };

        const snapshotLive = projectsRef.current.length > 0
          ? projectsRef.current
          : readProjectsFromLocalStorage(STORAGE_KEY_PROJECTS) || [];

        let merged = mergePreservingLiveDirty(snapshotLive, diskStories);
        if (merged.length === 0) {
          merged = [normalizeProject(DEFAULT_PROJECT)];
        }

        if (merged.length !== diskStories.length || (snapshotLive.length > 0 && diskStories.length === 0)) {
          const bulkRes = await fetch('/api/local/stories/bulk-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projects: merged.slice(0, 100) }),
          });
          const bulkData = await bulkRes.json();
          if (!cancelled && bulkRes.ok && bulkData?.success && Array.isArray(bulkData.stories) && bulkData.stories.length > 0) {
            const syncedFromServer: StoryProject[] = bulkData.stories.map(normalizeProject);
            merged = mergePreservingLiveDirty(projectsRef.current, syncedFromServer);
          }
        }

        if (cancelled) return;
        let finalResolvedList = merged;
        setProjects((liveProjects) => {
          finalResolvedList = mergePreservingLiveDirty(liveProjects, merged);
          projectsRef.current = finalResolvedList;
          return finalResolvedList;
        });
        setCurrentId((prev) => {
          const nextId = finalResolvedList.some((p) => p.id === prev) ? prev : finalResolvedList[0].id;
          currentIdRef.current = nextId;
          return nextId;
        });

        if (data.persona && typeof data.persona === 'object') {
          const nextPersona = { ...DEFAULT_PERSONA, ...data.persona };
          setPersonaState(nextPersona);
          try {
            localStorage.setItem(STORAGE_KEY_PERSONA, JSON.stringify(nextPersona));
          } catch {}
        }

        setSaveStatus('saved');
      } catch {
        if (!cancelled) setSaveStatus('browser-only');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Browser localStorage persistence
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(projects));
    } catch (err) {
      console.warn('Failed to save to localStorage:', err);
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CURRENT_ID, currentId);
    } catch {}
  }, [currentId]);

  // Debounced flush to local disk (.local-data/workbench-db.json)
  const flushDirtyToLocalDisk = useCallback(async () => {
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
            headers: { 'Content-Type': 'application/json' },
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
    } catch (err: any) {
      setSaveStatus('error');
      setSaveError(err?.message || '写入本地硬盘失败');
    }
  }, []);

  const scheduleLocalDiskSave = useCallback(
    (projectId: string) => {
      dirtyIdsRef.current.add(projectId);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        flushDirtyToLocalDisk();
      }, 800);
    },
    [flushDirtyToLocalDisk]
  );

  // Flush any pending debounced edits if the window closes or reloads
  useEffect(() => {
    const handleBeforeUnload = () => {
      const ids = Array.from(dirtyIdsRef.current);
      if (ids.length === 0) return;
      for (const id of ids) {
        const proj = projectsRef.current.find((p) => p.id === id);
        if (!proj) continue;
        try {
          fetch(`/api/local/stories/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ project: proj }),
            keepalive: true,
          }).catch(() => {});
        } catch {}
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await flushDirtyToLocalDisk();
  }, [flushDirtyToLocalDisk]);

  const syncNowToLocalDisk = async () => {
    setSaveStatus('saving');
    setSaveError('');
    try {
      const res = await fetch('/api/local/stories/bulk-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projects: projectsRef.current.slice(0, 100) }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '写入本地硬盘失败');
      }
      dirtyIdsRef.current.clear();
      setSaveStatus('saved');
    } catch (err: any) {
      setSaveStatus('error');
      setSaveError(err?.message || '同步到本地硬盘失败');
      throw err;
    }
  };

  const setSelectedGitHubRepo = useCallback((repoFullName: string) => {
    setSelectedGitHubRepoState(repoFullName);
    try {
      localStorage.setItem(STORAGE_KEY_GITHUB_REPO, repoFullName);
    } catch {}
  }, []);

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

  const getLatestCurrentProject = useCallback((): StoryProject => {
    const list = projectsRef.current;
    return list.find((p) => p.id === currentIdRef.current) || list[0] || DEFAULT_PROJECT;
  }, []);

  const updateProject = (updater: (prev: StoryProject) => StoryProject) => {
    const nowMs = Date.now();
    const label = new Date(nowMs).toLocaleDateString('zh-CN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const liveList = projectsRef.current;
    const resolvedTargetId = liveList.some((p) => p.id === currentIdRef.current)
      ? currentIdRef.current
      : liveList[0]?.id || currentIdRef.current;

    if (resolvedTargetId && resolvedTargetId !== currentIdRef.current) {
      currentIdRef.current = resolvedTargetId;
      setCurrentId(resolvedTargetId);
    }

    setProjects((prevProjects) => {
      const targetId = prevProjects.some((p) => p.id === resolvedTargetId)
        ? resolvedTargetId
        : prevProjects[0]?.id;
      if (!targetId) return prevProjects;
      const nextProjects = prevProjects.map((proj) => {
        if (proj.id === targetId) {
          const updated = updater(proj);
          return {
            ...updated,
            updatedAt: label,
            updatedAtMs: nowMs,
          };
        }
        return proj;
      });
      projectsRef.current = nextProjects;
      return nextProjects;
    });
    if (resolvedTargetId) {
      scheduleLocalDiskSave(resolvedTargetId);
    }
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
    const targetMode: StoryStyleMode = mode || currentProject.styleMode || 'urban_realism';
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
        authorName: currentProject.layoutSettings.authorName || DEFAULT_PROJECT.layoutSettings.authorName,
        accountName: currentProject.layoutSettings.accountName || DEFAULT_PROJECT.layoutSettings.accountName,
        theme: currentProject.layoutSettings.theme || DEFAULT_PROJECT.layoutSettings.theme,
        layoutFormat: currentProject.layoutSettings.layoutFormat || DEFAULT_PROJECT.layoutSettings.layoutFormat,
        ...(initialPatch?.layoutSettings || {}),
      },
      publishAudit: initialPatch?.publishAudit,
      wechatDraft: initialPatch?.wechatDraft,
      postPublishReview: initialPatch?.postPublishReview,
    };

    currentIdRef.current = newProj.id;
    setProjects((prev) => {
      const next = [newProj, ...prev];
      projectsRef.current = next;
      return next;
    });
    setCurrentId(newProj.id);
    setActiveStepState(targetStep);
    scheduleLocalDiskSave(newProj.id);
  };

  const switchProject = (projectId: string) => {
    const target = projectsRef.current.find((p) => p.id === projectId) || projects.find((p) => p.id === projectId);
    if (target) {
      currentIdRef.current = target.id;
      setCurrentId(target.id);
      setActiveStepState(target.currentStep || 1);
    }
  };

  const deleteProject = (projectId: string) => {
    fetch(`/api/local/stories/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    }).catch((e) => console.warn('Local disk delete warning:', e));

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
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      persona,
      projects: projectsRef.current,
    };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    const dateTag = new Date().toISOString().slice(0, 10);
    a.setAttribute('download', `story-workbench-backup-${dateTag}.json`);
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

      if (raw?.persona && typeof raw.persona === 'object') {
        setPersona({ ...DEFAULT_PERSONA, ...raw.persona });
      }

      normalized.forEach((p) => dirtyIdsRef.current.add(p.id));
      await flushDirtyToLocalDisk();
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
        saveStatus,
        saveError,
        syncNowToLocalDisk,
        flushPendingSave,
        getLatestCurrentProject,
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
