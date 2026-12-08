'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { AiOutlineCopilotPanel } from '@/components/studio/ai/AiOutlineCopilotPanel';

export default function StudioCurriculumBuilderPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
          <Sparkles className="h-6 w-6 text-primary" />
          Program Curriculum Builder
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Generate structured modules, lesson summaries, and draft courses
          tailored to your audience, then refine and price them in Courses.
        </p>
      </div>

      <AiOutlineCopilotPanel onComplete={async () => undefined} />
    </div>
  );
}
