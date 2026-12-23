import React, { useRef, useState } from 'react';
import { useStory } from '../../context/StoryContext';
import {
  X,
  PlusCircle,
  Trash2,
  Upload,
  Download,
  Clock,
} from 'lucide-react';

export const DraftDrawer: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const {
    currentProject,
    projects,
    saveStatus,
    switchProject,
    deleteProject,
    createNewProject,
    importProjectJson,
    exportProjectJson,
    exportAllWorkspaceBackup,
    importAllWorkspaceBackup,
  } = useStory();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fullBackupInputRef = useRef<HTMLInputElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string>('');

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const ok = await importProjectJson(file);
      if (ok) {
        onClose();
      }
    }
    e.target.value = '';
  };

  const handleFullBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await importAllWorkspaceBackup(file);
    setBackupNotice(res.ok ? `已导入并合并 ${res.count} 份草稿` : res.error || '导入失败');
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <div className="relative w-full max-w-md bg-white dark:bg-stone-900 border-l border-stone-200 dark:border-stone-800 h-full p-6 shadow-2xl flex flex-col justify-between z-10 overflow-hidden">
        <div className="space-y-6 flex-1 overflow-y-auto pr-1">
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif">
                草稿箱与本地存储
              </h2>
              <p className="text-2xs text-stone-500 mt-0.5">
                {saveStatus === 'saved'
                  ? '已自动保存至本地硬盘 (.local-data) 与浏览器 · 支持 JSON 备份'
                  : saveStatus === 'saving'
                  ? '正在写入本地硬盘...'
                  : '本地自动保存 · 支持单篇与整库 JSON 导入导出'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                createNewProject();
                onClose();
              }}
              className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>新建故事草稿</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="py-2 px-3 border border-stone-200 dark:border-stone-700 rounded-lg text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-stone-400 flex items-center gap-1.5 transition-colors"
              title="从 JSON 文件导入"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>导入 JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Projects List */}
          <div className="space-y-3">
            <div className="text-2xs font-semibold text-stone-400 uppercase tracking-wider">
              共保存 {projects.length} 个故事工程
            </div>

            {projects.map((proj) => {
              const isCurrent = proj.id === currentProject.id;
              return (
                <div
                  key={proj.id}
                  onClick={() => {
                    switchProject(proj.id);
                    onClose();
                  }}
                  className={`p-4 rounded-xl border text-left cursor-pointer transition-all relative group ${
                    isCurrent
                      ? 'border-amber-600 dark:border-amber-500 bg-amber-50/40 dark:bg-amber-950/20 shadow-xs'
                      : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 bg-stone-50/50 dark:bg-stone-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif line-clamp-1">
                      {proj.storyDraft.title || proj.title}
                    </h3>

                    {projects.length > 1 && (
                      confirmDeleteId === proj.id ? (
                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              deleteProject(proj.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 text-2xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded"
                          >
                            确认删
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 text-2xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(proj.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-stone-400 hover:text-rose-600 transition-opacity"
                          title="删除该草稿"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>

                  {proj.adaptation.selectedAngle && (
                    <p className="text-2xs text-amber-700 dark:text-amber-400 mt-1 truncate">
                      {proj.adaptation.selectedAngle.angleType}
                    </p>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-stone-200/50 dark:border-stone-800 flex items-center justify-between text-2xs text-stone-400">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{proj.updatedAt}</span>
                    </div>
                    <span className="font-mono tabular-nums">
                      {proj.storyDraft.wordCount || 0} 字 · 步骤 {proj.currentStep || 1}/5
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Drawer Bottom Bar */}
        <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2">
          <button
            onClick={exportProjectJson}
            className="w-full py-2 px-4 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出当前文章 JSON</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={exportAllWorkspaceBackup}
              className="py-1.5 px-2.5 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-300 text-2xs font-medium rounded-lg flex items-center justify-center gap-1 transition-colors"
            >
              <Download className="w-3 h-3 text-amber-600" />
              <span>整库备份导出</span>
            </button>
            <button
              type="button"
              onClick={() => fullBackupInputRef.current?.click()}
              className="py-1.5 px-2.5 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-300 text-2xs font-medium rounded-lg flex items-center justify-center gap-1 transition-colors"
            >
              <Upload className="w-3 h-3 text-amber-600" />
              <span>导入整库恢复</span>
            </button>
            <input
              ref={fullBackupInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleFullBackupImport}
            />
          </div>
          {backupNotice && (
            <div className="text-2xs text-center text-amber-700 dark:text-amber-400">{backupNotice}</div>
          )}
        </div>
      </div>
    </div>
  );
};
