import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  History,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Send,
} from 'lucide-react';
import { Badge, Button, Tabs } from '../ui/Primitives';

export interface ObjectFact {
  label: string;
  value: React.ReactNode;
}

export interface ObjectTab {
  id: string;
  label: string;
  content: React.ReactNode;
}

export interface ChatterEntry {
  id: string;
  type: 'note' | 'audit';
  author: string;
  timestamp: string;
  message: string;
}

interface ErpObjectPageProps {
  documentId: string;
  title: string;
  status: string;
  onBack: () => void;
  facts: ObjectFact[];
  lifecycleStages?: string[];
  currentStage?: string;
  saveState?: 'saved' | 'unsaved' | 'saving';
  actions?: React.ReactNode;
  tabs: ObjectTab[];
  chatterEntries?: ChatterEntry[];
  onAddChatterNote?: (message: string) => void;
}

export const ErpObjectPage: React.FC<ErpObjectPageProps> = ({
  documentId,
  title,
  status,
  onBack,
  facts,
  lifecycleStages,
  currentStage,
  saveState = 'saved',
  actions,
  tabs,
  chatterEntries = [],
  onAddChatterNote,
}) => {
  const [activeTab, setActiveTab] = useState(tabs[0]?.id || 'details');
  const [chatterOpen, setChatterOpen] = useState(true);
  const [chatterFilter, setChatterFilter] = useState<'all' | 'note' | 'audit'>('all');
  const [noteInput, setNoteInput] = useState('');
  const [localNotes, setLocalNotes] = useState<ChatterEntry[]>([]);

  const allEntries = [...localNotes, ...chatterEntries].filter((e) =>
    chatterFilter === 'all' ? true : e.type === chatterFilter
  );

  const stageIndex = lifecycleStages
    ? lifecycleStages.findIndex((s) => s.toLowerCase() === (currentStage || status).toLowerCase())
    : -1;

  const handleSubmitNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    if (onAddChatterNote) {
      onAddChatterNote(trimmed);
    } else {
      setLocalNotes((prev) => [
        {
          id: `note-${Date.now()}`,
          type: 'note',
          author: 'Current User',
          timestamp: new Date().toLocaleTimeString(),
          message: trimmed,
        },
        ...prev,
      ]);
    }
    setNoteInput('');
  };

  return (
    <div className="space-y-4">
      {/* Sticky Object Header */}
      <div className="glass-tier-1 rounded-[10px] p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={onBack} className="shrink-0 mt-0.5">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-[#9CA3AF]">{documentId}</span>
                <Badge status={status}>{status}</Badge>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                    saveState === 'unsaved'
                      ? 'text-[#FBBF24] bg-[rgba(245,158,11,0.12)] border-[rgba(245,158,11,0.25)]'
                      : 'text-[#9CA3AF] bg-white/[0.04] border-white/[0.08]'
                  }`}
                >
                  {saveState === 'saving'
                    ? 'Saving...'
                    : saveState === 'unsaved'
                      ? 'Unsaved changes'
                      : 'Saved'}
                </span>
              </div>
              <h1 className="text-lg font-semibold text-[#F3F4F6] tracking-tight mt-1 truncate">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setChatterOpen((o) => !o)}
              title="Toggle Chatter & Audit Trail"
            >
              {chatterOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Activity Rail</span>
            </Button>
          </div>
        </div>

        {/* Key Facts Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-white/[0.07] pt-3">
          {facts.map((fact) => (
            <div key={fact.label}>
              <div className="text-[11px] uppercase tracking-wider text-[#6B7280]">
                {fact.label}
              </div>
              <div className="mt-0.5 text-[13px] font-medium text-[#F3F4F6] tabular-nums">
                {fact.value}
              </div>
            </div>
          ))}
        </div>

        {/* Horizontal Document Lifecycle Bar */}
        {lifecycleStages && lifecycleStages.length > 0 && (
          <div className="flex items-center gap-1.5 border-t border-white/[0.07] pt-3 overflow-x-auto">
            {lifecycleStages.map((stage, idx) => {
              const completed = stageIndex > idx;
              const active = stageIndex === idx;
              return (
                <div
                  key={stage}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    active
                      ? 'border-app-primary bg-[rgba(59,130,246,0.14)] text-[#60A5FA]'
                      : completed
                        ? 'border-[rgba(16,185,129,0.28)] bg-[rgba(16,185,129,0.1)] text-[#34D399]'
                        : 'border-white/[0.07] bg-[#141820] text-[#6B7280]'
                  }`}
                >
                  {completed && <Check className="w-3 h-3" />}
                  <span>{stage}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Split: Object Tabs + Collapsible Chatter Rail */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full space-y-3">
          <Tabs
            items={tabs.map((t) => ({ id: t.id, label: t.label }))}
            value={activeTab}
            onChange={setActiveTab}
          />
          <div className="glass-tier-1 rounded-[10px] p-4">
            {tabs.find((t) => t.id === activeTab)?.content}
          </div>
        </div>

        {chatterOpen && (
          <aside className="w-full lg:w-[320px] shrink-0 glass-tier-1 rounded-[10px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Chatter &amp; Audit Trail
              </span>
              <Tabs
                value={chatterFilter}
                onChange={(v) => setChatterFilter(v as 'all' | 'note' | 'audit')}
                items={[
                  { id: 'all', label: 'All' },
                  { id: 'note', label: 'Notes' },
                  { id: 'audit', label: 'Audit' },
                ]}
              />
            </div>

            <form onSubmit={handleSubmitNote} className="space-y-2">
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Log internal note or comment..."
                className="text-xs"
              />
              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="xs">
                  <Send className="w-3 h-3" />
                  Post Note
                </Button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {allEntries.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#6B7280]">
                  No activity recorded yet.
                </div>
              ) : (
                allEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-md border border-white/[0.07] bg-[#141820] p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#F3F4F6]">
                        {entry.type === 'audit' ? (
                          <History className="w-3 h-3 text-[#60A5FA]" />
                        ) : (
                          <MessageSquare className="w-3 h-3 text-[#34D399]" />
                        )}
                        {entry.author}
                      </span>
                      <span className="font-mono text-[10px] text-[#6B7280]">
                        {entry.timestamp}
                      </span>
                    </div>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">{entry.message}</p>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
