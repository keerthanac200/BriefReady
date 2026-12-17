import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Eraser,
  Filter,
  Info,
  ListChecks,
  Loader2,
  MessageSquareOff,
  MessagesSquare,
  PackageCheck,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { SAMPLE_CONVERSATIONS } from '@/data/sampleConversations';
import { cn } from '@/lib/utils';
import {
  ChatCleanerPendingError,
  cleanClientConversation,
} from '@/services/chatCleanerService';
import { useBriefStore } from '@/store/useBriefStore';
import type {
  ChatSourceFormat,
  CleanedChatItem,
  CleanedChatResult,
  CleanedSectionKey,
} from '@/types/chatCleaner';

const EMPTY_CLEANED_RESULT: CleanedChatResult = {
  requirements: [],
  deliverables: [],
  deadlines: [],
  clientExpectations: [],
  constraints: [],
  irrelevantMessages: [],
  meta: {
    processedAt: '',
    sourceFormat: 'whatsapp',
    isBackendConnected: false,
  },
};

const SOURCE_FORMAT_OPTIONS: Array<{ value: ChatSourceFormat; label: string }> = [
  { value: 'whatsapp', label: 'WhatsApp Chat' },
  { value: 'email', label: 'Email Thread' },
  { value: 'chat_thread', label: 'Slack / Chat History' },
  { value: 'notes', label: 'Unstructured Discussion' },
];

const SECTION_CONFIG: Array<{
  key: CleanedSectionKey;
  title: string;
  description: string;
  emptyText: string;
  icon: typeof CheckCircle2;
  accentClass: string;
  badgeVariant: 'confirmed' | 'teal' | 'unclear' | 'navy' | 'missing' | 'secondary';
}> = [
  {
    key: 'requirements',
    title: 'Actual Project Requirements',
    description: 'Core functional and technical needs extracted from the conversation.',
    emptyText: 'No extracted project requirements yet.',
    icon: CheckCircle2,
    accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    badgeVariant: 'confirmed',
  },
  {
    key: 'deliverables',
    title: 'Deliverables',
    description: 'Concrete outputs, pages, integrations, or artifacts the client expects.',
    emptyText: 'No deliverables extracted yet.',
    icon: PackageCheck,
    accentClass: 'bg-teal-50 text-teal-700 border-teal-200/80',
    badgeVariant: 'teal',
  },
  {
    key: 'deadlines',
    title: 'Deadlines',
    description: 'Target launch dates, milestones, demos, and time-sensitive commitments.',
    emptyText: 'No deadlines extracted yet.',
    icon: CalendarClock,
    accentClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
    badgeVariant: 'unclear',
  },
  {
    key: 'clientExpectations',
    title: 'Client Expectations',
    description: 'Communication cadence, branding preferences, quality bar, or workflow habits.',
    emptyText: 'No client expectations extracted yet.',
    icon: UserCheck,
    accentClass: 'bg-slate-100 text-[#101B35] border-slate-200',
    badgeVariant: 'navy',
  },
  {
    key: 'constraints',
    title: 'Constraints',
    description: 'Budget caps, forbidden stacks, legacy systems, or device limitations.',
    emptyText: 'No constraints extracted yet.',
    icon: ShieldAlert,
    accentClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
    badgeVariant: 'missing',
  },
  {
    key: 'irrelevantMessages',
    title: 'Irrelevant or Unrelated Messages',
    description: 'Small talk, greetings, and off-topic chatter filtered out before brief analysis.',
    emptyText: 'No unrelated messages flagged yet.',
    icon: MessageSquareOff,
    accentClass: 'bg-slate-100 text-slate-600 border-slate-200',
    badgeVariant: 'secondary',
  },
];

function compileCleanedPrompt(result: CleanedChatResult): string {
  const sections: Array<{ heading: string; items: CleanedChatItem[] }> = [
    { heading: 'Project Requirements', items: result.requirements },
    { heading: 'Deliverables', items: result.deliverables },
    { heading: 'Deadlines & Milestones', items: result.deadlines },
    { heading: 'Client Expectations', items: result.clientExpectations },
    { heading: 'Constraints', items: result.constraints },
  ];

  return sections
    .filter((section) => section.items.length > 0)
    .map(
      (section) =>
        `${section.heading}:\n${section.items.map((item) => `- ${item.text}`).join('\n')}`
    )
    .join('\n\n');
}

export function ChatCleanerWorkspace() {
  const { submitTextToAnalysis, status: analysisStatus } = useBriefStore();

  const [rawConversation, setRawConversation] = useState('');
  const [sourceFormat, setSourceFormat] = useState<ChatSourceFormat>('whatsapp');
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);
  const [cleanError, setCleanError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [cleanedResult, setCleanedResult] = useState<CleanedChatResult>(EMPTY_CLEANED_RESULT);

  const [editingItem, setEditingItem] = useState<{
    section: CleanedSectionKey;
    id: string;
    value: string;
  } | null>(null);
  const [addingSection, setAddingSection] = useState<CleanedSectionKey | null>(null);
  const [newItemText, setNewItemText] = useState('');

  const compiledSignalText = useMemo(
    () => compileCleanedPrompt(cleanedResult),
    [cleanedResult]
  );

  const totalActionableCount =
    cleanedResult.requirements.length +
    cleanedResult.deliverables.length +
    cleanedResult.deadlines.length +
    cleanedResult.clientExpectations.length +
    cleanedResult.constraints.length;

  const isAnalyzing = analysisStatus === 'analyzing';

  function handleSelectSample(sampleId: string) {
    const sample = SAMPLE_CONVERSATIONS.find((item) => item.id === sampleId);
    if (!sample) return;
    setRawConversation(sample.text);
    setSourceFormat(sample.sourceFormat);
    setSelectedSampleId(sample.id);
    setCleanError(null);
    setPendingNotice(null);
  }

  function handleClearText() {
    setRawConversation('');
    setSelectedSampleId(null);
    setCleanError(null);
    setPendingNotice(null);
  }

  async function handleCleanConversation() {
    setCleanError(null);
    setPendingNotice(null);

    if (!rawConversation.trim()) {
      setCleanError('Please paste a client conversation or load a sample conversation first.');
      return;
    }

    setIsCleaning(true);
    try {
      const result = await cleanClientConversation({
        rawConversation,
        sourceFormat,
      });
      setCleanedResult(result);
    } catch (error) {
      if (error instanceof ChatCleanerPendingError) {
        setPendingNotice(error.message);
      } else {
        setCleanError(
          error instanceof Error
            ? error.message
            : 'Unable to process conversation right now.'
        );
      }
    } finally {
      setIsCleaning(false);
    }
  }

  function handleSaveEdit() {
    if (!editingItem) return;
    const trimmed = editingItem.value.trim();
    if (!trimmed) return;

    setCleanedResult((prev) => ({
      ...prev,
      [editingItem.section]: prev[editingItem.section].map((item) =>
        item.id === editingItem.id ? { ...item, text: trimmed } : item
      ),
    }));
    setEditingItem(null);
  }

  function handleRemoveItem(section: CleanedSectionKey, id: string) {
    setCleanedResult((prev) => ({
      ...prev,
      [section]: prev[section].filter((item) => item.id !== id),
    }));
  }

  function handleAddManualItem(section: CleanedSectionKey) {
    const trimmed = newItemText.trim();
    if (!trimmed) return;

    const item: CleanedChatItem = {
      id: `${section}-${Date.now()}`,
      text: trimmed,
    };

    setCleanedResult((prev) => ({
      ...prev,
      [section]: [...prev[section], item],
    }));
    setNewItemText('');
    setAddingSection(null);
  }

  async function handleSendToAnalysis(autoAnalyze: boolean) {
    if (!compiledSignalText.trim()) return;
    await submitTextToAnalysis(compiledSignalText, { autoAnalyze });
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Page Heading */}
      <div className="mx-auto max-w-3xl text-center">
        <Badge variant="teal" className="mb-3 px-3 py-1 text-xs font-medium">
          <Filter className="h-3.5 w-3.5" />
          Messy Chat Cleaner
        </Badge>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101B35] sm:text-3xl lg:text-4xl">
          Extract real project scope from noisy client threads.
        </h1>
        <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Paste long WhatsApp chats, forwarded email chains, or unstructured Slack threads. Separate
          requirements, deliverables, deadlines, and constraints from off-topic chatter before
          running full brief analysis.
        </p>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Raw Conversation Input */}
        <div className="space-y-5 lg:col-span-5">
          <Card className="overflow-hidden border-slate-200/90 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-200/70 bg-teal-50 text-teal-700">
                    <MessagesSquare className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-semibold text-[#101B35]">
                      Paste Client Conversation
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Supports WhatsApp logs, email chains, or raw chat transcripts.
                    </CardDescription>
                  </div>
                </div>

                {rawConversation.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearText}
                    disabled={isCleaning}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear Text
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              <div>
                <label
                  htmlFor="chat-source-format"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Conversation Format
                </label>
                <select
                  id="chat-source-format"
                  value={sourceFormat}
                  onChange={(e) => setSourceFormat(e.target.value as ChatSourceFormat)}
                  disabled={isCleaning}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                >
                  {SOURCE_FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="messy-chat-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Raw Conversation History
                </label>
                <Textarea
                  id="messy-chat-input"
                  rows={11}
                  value={rawConversation}
                  onChange={(e) => {
                    setRawConversation(e.target.value);
                    setSelectedSampleId(null);
                    setCleanError(null);
                  }}
                  disabled={isCleaning}
                  placeholder="Paste the full WhatsApp thread, email chain, or chat messages here..."
                  className="min-h-[260px] resize-y border-slate-200 bg-slate-50/40 text-sm leading-relaxed focus-visible:bg-white"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                  <span>{rawConversation.length} characters</span>
                  <span>
                    {rawConversation.trim()
                      ? `${rawConversation.trim().split(/\r?\n/).length} lines`
                      : 'Waiting for input'}
                  </span>
                </div>
              </div>

              {cleanError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{cleanError}</span>
                </div>
              )}

              {pendingNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-1">
                    <p className="font-semibold">Backend / AI Integration Pending</p>
                    <p className="leading-relaxed text-amber-800">{pendingNotice}</p>
                    <p className="text-[11px] text-amber-700">
                      You can also test the structured editor on the right by adding items manually
                      and sending them to the Analysis Workspace.
                    </p>
                  </div>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-slate-500">
                Requires backend AI cleaner endpoint
              </span>
              <Button
                type="button"
                variant="teal"
                size="lg"
                disabled={isCleaning}
                onClick={() => void handleCleanConversation()}
                className="w-full sm:w-auto"
              >
                {isCleaning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Cleaning Conversation...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Clean Conversation
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>

          {/* Sample Conversation Options */}
          <Card className="border-slate-200/90 bg-white shadow-2xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-[#101B35]">
                Sample Conversations for Testing
              </CardTitle>
              <CardDescription className="text-xs">
                Load a sample messy thread into the input box to test the cleaner UI.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {SAMPLE_CONVERSATIONS.map((sample) => {
                const isSelected = selectedSampleId === sample.id;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isCleaning}
                    onClick={() => handleSelectSample(sample.id)}
                    className={cn(
                      'w-full rounded-xl border p-3 text-left transition-all cursor-pointer',
                      isSelected
                        ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/15'
                        : 'border-slate-200/90 bg-slate-50/40 hover:border-slate-300 hover:bg-white'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-semibold text-[#101B35]">
                        {sample.label}
                      </span>
                      <Badge variant={isSelected ? 'teal' : 'outline'} className="text-[10px]">
                        {isSelected ? 'Loaded' : 'Use Sample'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{sample.description}</p>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </div>

        {/* Right: Structured 6-Section Results Workspace */}
        <div className="space-y-5 lg:col-span-7">
          <Card className="border-slate-200/90 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#101B35] text-teal-400">
                    <ListChecks className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base font-semibold text-[#101B35]">
                        Structured Extraction Results
                      </CardTitle>
                      <Badge variant="outline" className="text-[11px] tabular-nums">
                        {totalActionableCount} Actionable {totalActionableCount === 1 ? 'Item' : 'Items'}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Review, edit, or refine extracted points before sending them to Analysis Workspace.
                    </CardDescription>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!compiledSignalText || isAnalyzing}
                    onClick={() => void handleSendToAnalysis(false)}
                  >
                    Open in Request
                  </Button>
                  <Button
                    type="button"
                    variant="teal"
                    size="sm"
                    disabled={!compiledSignalText || isAnalyzing}
                    onClick={() => void handleSendToAnalysis(true)}
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Analyzing...
                      </>
                    ) : (
                      <>
                        Send to Analysis Workspace
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              {isCleaning ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {SECTION_CONFIG.map((section) => {
                    const Icon = section.icon;
                    const items = cleanedResult[section.key];
                    const isAddingHere = addingSection === section.key;

                    return (
                      <div
                        key={section.key}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <div
                              className={cn(
                                'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                                section.accentClass
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h2 className="font-display text-sm font-semibold text-[#101B35]">
                                  {section.title}
                                </h2>
                                <Badge variant={section.badgeVariant} className="tabular-nums text-[11px]">
                                  {items.length}
                                </Badge>
                              </div>
                              <p className="text-xs text-slate-500">{section.description}</p>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setAddingSection(isAddingHere ? null : section.key);
                              setNewItemText('');
                            }}
                            className="h-7 px-2 text-xs text-teal-700 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </Button>
                        </div>

                        {isAddingHere && (
                          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-teal-200 bg-white p-2.5 sm:flex-row">
                            <input
                              type="text"
                              value={newItemText}
                              onChange={(e) => setNewItemText(e.target.value)}
                              placeholder={`Add item to ${section.title.toLowerCase()}...`}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddManualItem(section.key);
                                }
                              }}
                              className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#101B35] focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                            />
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="teal"
                                size="sm"
                                disabled={!newItemText.trim()}
                                onClick={() => handleAddManualItem(section.key)}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setAddingSection(null);
                                  setNewItemText('');
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}

                        {items.length === 0 ? (
                          <p className="mt-3 rounded-lg border border-dashed border-slate-200 bg-white/70 px-3 py-2.5 text-xs text-slate-400">
                            {section.emptyText}
                          </p>
                        ) : (
                          <ul className="mt-3 space-y-2">
                            {items.map((item) => {
                              const isEditing =
                                editingItem?.section === section.key &&
                                editingItem.id === item.id;

                              return (
                                <li
                                  key={item.id}
                                  className="rounded-lg border border-slate-200/80 bg-white px-3 py-2.5"
                                >
                                  {isEditing ? (
                                    <div className="space-y-2">
                                      <textarea
                                        rows={2}
                                        value={editingItem.value}
                                        onChange={(e) =>
                                          setEditingItem({
                                            ...editingItem,
                                            value: e.target.value,
                                          })
                                        }
                                        className="w-full rounded-lg border border-teal-400 px-2.5 py-1.5 text-xs text-[#101B35] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                                      />
                                      <div className="flex justify-end gap-1.5">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => setEditingItem(null)}
                                        >
                                          Cancel
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="teal"
                                          size="sm"
                                          disabled={!editingItem.value.trim()}
                                          onClick={handleSaveEdit}
                                        >
                                          Save
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-xs leading-relaxed text-slate-700 sm:text-sm">
                                        {item.text}
                                      </p>
                                      <div className="flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          aria-label="Edit extracted item"
                                          onClick={() =>
                                            setEditingItem({
                                              section: section.key,
                                              id: item.id,
                                              value: item.text,
                                            })
                                          }
                                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#101B35] cursor-pointer"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label="Remove extracted item"
                                          onClick={() =>
                                            handleRemoveItem(section.key, item.id)
                                          }
                                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
