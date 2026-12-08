import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { LessonProgressStatus, XapiStatementInput } from '@openlms/types';
import { EnrollmentService } from 'src/modules/enrollment/enrollment.service';
import { IntegrationRepository } from '../repository/integration.repository';

@Injectable()
export class XapiService {
  constructor(
    private readonly integrationRepository: IntegrationRepository,
    private readonly enrollmentService: EnrollmentService,
  ) {}

  private isCompletionVerb(verbId: string, result?: XapiStatementInput['result']): boolean {
    if (result?.completion === true || result?.success === true) return true;
    const normalized = verbId.toLowerCase();
    return (
      normalized.endsWith('/completed') ||
      normalized.endsWith('/passed') ||
      normalized === 'completed' ||
      normalized === 'passed'
    );
  }

  async ingestStatement(
    tenantId: string,
    actorUserId: string | undefined,
    input: XapiStatementInput,
  ) {
    const statementId = input.id || crypto.randomUUID();
    const actorLabel =
      input.actor.name ||
      input.actor.mbox?.replace(/^mailto:/i, '') ||
      input.actor.account?.name ||
      'External Learner';

    const verbLabel =
      input.verb.display?.['en-US'] ||
      input.verb.display?.en ||
      Object.values(input.verb.display || {})[0] ||
      input.verb.id.split('/').pop();

    const courseId = input.context?.courseId;
    const lessonId = input.context?.lessonId;

    const saved = await this.integrationRepository.createXapiStatement({
      tenant_id: new Types.ObjectId(tenantId),
      statement_id: statementId,
      user_id:
        actorUserId && Types.ObjectId.isValid(actorUserId)
          ? new Types.ObjectId(actorUserId)
          : undefined,
      course_id:
        courseId && Types.ObjectId.isValid(courseId)
          ? new Types.ObjectId(courseId)
          : undefined,
      lesson_id:
        lessonId && Types.ObjectId.isValid(lessonId)
          ? new Types.ObjectId(lessonId)
          : undefined,
      actor_label: actorLabel,
      verb_id: input.verb.id,
      verb_label: verbLabel,
      object_id: input.object.id,
      result: input.result as Record<string, any> | undefined,
      raw_statement: input as unknown as Record<string, any>,
    });

    let progressSynced = false;
    if (
      actorUserId &&
      courseId &&
      lessonId &&
      this.isCompletionVerb(input.verb.id, input.result)
    ) {
      try {
        await this.enrollmentService.updateLessonProgress(
          tenantId,
          actorUserId,
          courseId,
          lessonId,
          {
            status: LessonProgressStatus.COMPLETED,
            quizScore:
              typeof input.result?.score?.scaled === 'number'
                ? Math.round(input.result.score.scaled * 100)
                : input.result?.score?.raw,
          },
        );
        progressSynced = true;
      } catch {
        progressSynced = false;
      }
    }

    return {
      statementId: saved.statement_id,
      storedId: String(saved._id),
      progressSynced,
    };
  }

  async listRecentStatements(tenantId: string, limit = 25) {
    const docs = await this.integrationRepository.listRecentXapiStatements(
      tenantId,
      limit,
    );
    return docs.map((d: Record<string, any>) => ({
      id: String(d._id),
      statementId: d.statement_id,
      actorLabel: d.actor_label,
      verbId: d.verb_id,
      verbLabel: d.verb_label,
      objectId: d.object_id,
      courseId: d.course_id ? String(d.course_id) : undefined,
      lessonId: d.lesson_id ? String(d.lesson_id) : undefined,
      result: d.result,
      createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : undefined,
    }));
  }
}
