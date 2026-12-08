'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Bot,
  CornerDownLeft,
  Loader2,
  Sparkles,
  User,
} from 'lucide-react';
import type { AskTutorResponse, TutorCitation } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
    submitQuestion(question);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <div>
            <p className="text-xs font-semibold text-foreground">
              AI Study Tutor — {courseTitle}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {lessonTitle
                ? `Prioritizing current lesson: ${lessonTitle}`
                : 'Answers grounded directly in indexed course lessons'}
            </p>
          </div>
        </div>
        <Badge variant="outline" className="text-[10px]">
          Cited RAG
        </Badge>
      </div>

      {messages.length === 0 ? (
        <div className="space-y-2 rounded-lg border border-dashed border-border p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Try asking about your
            course content:
          </p>
          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((prompt) => (
              <Button
                key={prompt}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto whitespace-normal py-1.5 text-left text-xs"
                onClick={() => submitQuestion(prompt)}
                disabled={loading}
              >
                {prompt}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.role === 'user'
                  ? 'ml-auto max-w-[85%] rounded-lg bg-primary px-3.5 py-2.5 text-sm text-primary-foreground'
                  : 'mr-auto max-w-[95%] space-y-2.5 rounded-lg border border-border bg-card px-3.5 py-3 text-sm text-foreground'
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
              <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>

              {msg.citations && msg.citations.length > 0 ? (
                <div className="space-y-1.5 border-t border-border/70 pt-2">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Grounded Sources ({msg.citations.length}):
                  </p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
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
                          className="rounded-md border border-border bg-muted/40 p-2 text-left transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-muted/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1 truncate text-xs font-medium text-primary">
                              <BookOpen className="h-3 w-3 shrink-0" />
                              {cit.lessonTitle}
                            </span>
                            <Badge variant="outline" className="shrink-0 text-[10px]">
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
        </div>
      )}

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question grounded in your course lessons..."
          disabled={loading}
        />
        <Button type="submit" disabled={loading || question.trim().length < 2}>
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CornerDownLeft className="h-4 w-4" />
          )}
          Ask
        </Button>
      </form>
    </div>
  );
}
