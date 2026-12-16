'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  CornerDownLeft,
  Loader2,
  RotateCcw,
  Sparkles,
  User,
} from 'lucide-react';
import type { AskTutorResponse, TutorCitation } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

interface TutorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: TutorCitation[];
  model?: string;
}

export interface CourseAiTutorProps {
  courseId: string;
  courseTitle: string;
  lessonId?: string;
  lessonTitle?: string;
  tenantSlug: string;
  onSelectLesson: (lessonId: string) => void;
}

const STARTER_PROMPTS = [
  'Summarize the key concepts in this lesson',
  'What are the most important takeaways in this course?',
  'Give me a short practice question with explanation',
];

export function CourseAiTutor({
  courseId,
  courseTitle,
  lessonId,
  lessonTitle,
  tenantSlug,
  onSelectLesson,
}: CourseAiTutorProps) {
  const [messages, setMessages] = useState<TutorChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  const submitQuestion = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (trimmed.length < 2 || loading) return;

    setError(null);
    const userMsg: TutorChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const nextHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await fetch('/api/v1/ai/tutor/ask', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          courseId,
          lessonId,
          question: trimmed,
          history: nextHistory,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to get an answer from AI Study Tutor.');
        return;
      }

      const payload = data as AskTutorResponse;
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: payload.answer,
          citations: payload.citations || [],
          model: payload.model,
        },
      ]);
    } catch {
      setError('Network error while contacting AI Study Tutor.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitQuestion(question);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact Context Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/25 px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-foreground">
            {courseTitle}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {lessonTitle
              ? `Focus: ${lessonTitle}`
              : 'Grounded in indexed course lessons'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {messages.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              disabled={loading}
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </Button>
          ) : null}
          <Badge variant="outline" className="text-[10px]">
            Cited RAG
          </Badge>
        </div>
      </div>

      {/* Scrollable Chat Viewport */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-6">
            <div className="my-auto flex flex-col items-center px-2 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                <Bot className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">
                Ask anything about this lesson
              </h3>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Get explanations, quick summaries, and practice questions with
                direct links back to your course sections.
              </p>
            </div>

            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Sparkles className="h-3 w-3 text-primary" /> Suggested prompts
              </p>
              <div className="flex flex-col gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitQuestion(prompt)}
                    disabled={loading}
                    className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-left text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-muted/60 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-sm text-primary-foreground shadow-xs'
                    : 'mr-auto max-w-[95%] space-y-2.5 rounded-2xl rounded-bl-sm border border-border bg-muted/25 px-3.5 py-3 text-sm text-foreground'
                }
              >
                <div className="flex items-center gap-1.5 text-[11px] opacity-75">
                  {msg.role === 'user' ? (
                    <>
                      <User className="h-3 w-3" /> You
                    </>
                  ) : (
                    <>
                      <Bot className="h-3 w-3 text-primary" /> Study Tutor
                      {msg.model ? ` · ${msg.model}` : ''}
                    </>
                  )}
                </div>
                <p className="whitespace-pre-line leading-relaxed">
                  {msg.content}
                </p>

                {msg.citations && msg.citations.length > 0 ? (
                  <div className="space-y-1.5 border-t border-border/70 pt-2">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Grounded Sources ({msg.citations.length}):
                    </p>
                    <div className="grid gap-1.5">
                      {msg.citations.map((cit, idx) => {
                        const isOverview = cit.lessonId === cit.courseId;
                        return (
                          <button
                            key={`${cit.lessonId}-${cit.sourceType}-${idx}`}
                            type="button"
                            onClick={() => {
                              if (!isOverview) {
                                onSelectLesson(cit.lessonId);
                              }
                            }}
                            disabled={isOverview}
                            className="rounded-md border border-border bg-card p-2 text-left transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-card"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1 truncate text-xs font-medium text-primary">
                                <BookOpen className="h-3 w-3 shrink-0" />
                                {cit.lessonTitle}
                              </span>
                              <Badge
                                variant="outline"
                                className="shrink-0 text-[10px]"
                              >
                                {cit.sourceType}
                              </Badge>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                              {cit.excerpt}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ))}

            {loading ? (
              <div className="mr-auto flex items-center gap-2 rounded-2xl rounded-bl-sm border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                Searching course lessons &amp; drafting response...
              </div>
            ) : null}

            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Pinned Bottom Composer */}
      <div className="shrink-0 border-t border-border bg-card p-3">
        {error ? (
          <div
            className="mb-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-1.5">
          <div className="flex items-end gap-2">
            <Textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question grounded in your course lessons..."
              disabled={loading}
              className="min-h-[44px] max-h-28 resize-none text-sm"
            />
            <Button
              type="submit"
              size="icon"
              disabled={loading || question.trim().length < 2}
              aria-label="Send question"
              className="h-11 w-11 shrink-0"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CornerDownLeft className="h-4 w-4" />
              )}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Press Enter to ask · Shift+Enter for new line
          </p>
        </form>
      </div>
    </div>
  );
}
