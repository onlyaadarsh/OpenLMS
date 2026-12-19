'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { CertificateDetail } from '@openlms/types';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  GraduationCap,
  Lock,
  PlayCircle,
  Sparkles,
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
import { Progress } from '@/components/ui/progress';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

interface EnrollmentCourseSummary {
  _id: string;
  slug: string;
  title: string;
  subtitle?: string;
  thumbnail_url?: string;
  category?: string;
  total_lessons: number;
  access_type?: string;
  status?: string;
}

interface MyEnrollmentItem {
  _id: string;
  status: string;
  progress_percent: number;
  completed_lessons_count: number;
  enrolled_at: string;
  course_id: EnrollmentCourseSummary | null;
}

export default function MyLearningPage() {
  const { tenant, theme, basePath, actor, actorLoading } = useTenantContext();
  const { t } = useTenantCopy();

  const [enrollments, setEnrollments] = useState<MyEnrollmentItem[]>([]);
  const [certificates, setCertificates] = useState<CertificateDetail[]>([]);
  const [claimingCourseId, setClaimingCourseId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLearningData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const [enrRes, certRes] = await Promise.all([
        fetch('/api/v1/enrollments/my', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
        fetch('/api/v1/certificates/my', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
      ]);

      const data = await enrRes.json().catch(() => []);
      if (!enrRes.ok) {
        throw new Error(data.message || 'Unable to load enrollments.');
      }
      setEnrollments(Array.isArray(data) ? data : []);

      if (certRes.ok) {
        const certData = await certRes.json().catch(() => []);
        setCertificates(Array.isArray(certData) ? certData : []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load enrollments.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    if (actorLoading) return;
    if (!actor) {
      setLoading(false);
      return;
    }
    loadLearningData();
  }, [actor, actorLoading, loadLearningData]);

  const certByCourseId = useMemo(() => {
    const map = new Map<string, CertificateDetail>();
    for (const cert of certificates) {
      map.set(cert.courseId, cert);
    }
    return map;
  }, [certificates]);

  const handleDownloadPdf = async (credentialId: string) => {
    const res = await fetch(
      `/api/v1/certificates/${encodeURIComponent(credentialId)}/pdf`,
      {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      },
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `certificate-${credentialId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleClaimCertificate = async (courseId: string) => {
    setClaimingCourseId(courseId);
    setError(null);
    try {
      const res = await fetch('/api/v1/certificates/issue', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({ courseId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to claim certificate.');
        return;
      }
      await loadLearningData();
    } finally {
      setClaimingCourseId(null);
    }
  };

  const validEnrollments = useMemo(
    () => enrollments.filter((item) => Boolean(item.course_id)),
    [enrollments],
  );

  const stats = useMemo(() => {
    const total = validEnrollments.length;
    const completed = validEnrollments.filter(
      (e) => e.status === 'completed' || e.progress_percent >= 100,
    ).length;
    const avgProgress =
      total > 0
        ? Math.round(
            validEnrollments.reduce(
              (acc, item) => acc + (item.progress_percent || 0),
              0,
            ) / total,
          )
        : 0;
    return { total, completed, avgProgress };
  }, [validEnrollments]);

  if (actorLoading || (actor && loading)) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-12">
        <div className="space-y-4">
          <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-80 animate-pulse rounded-md bg-muted" />
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-xl border border-border bg-muted/40"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (!actor) {
    return (
      <main className="mx-auto flex min-h-[65vh] max-w-xl items-center px-6 py-12">
        <Card variant={theme.components.cardVariant} className="w-full shadow-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <GraduationCap className="h-6 w-6" />
            </div>
            <CardTitle className="text-2xl">Sign in to view your courses</CardTitle>
            <CardDescription>
              Access your enrolled {t('course.plural', 'Courses').toLowerCase()},
              resume lessons, and track your completion progress.
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-wrap justify-center gap-3">
            <Button asChild shape={theme.components.buttonVariant}>
              <Link href={withBasePath(basePath, '/login')}>Sign In</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              shape={theme.components.buttonVariant}
            >
              <Link href={withBasePath(basePath, '/courses')}>
                Browse Catalog
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </main>
    );
  }

  const brandName = theme.branding.brandName || tenant.name;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-8 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Learner Portal · {brandName}
          </p>
          <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
            Welcome back, {actor.firstName || actor.email}
          </h1>
          <p className="text-sm text-muted-foreground">
            Pick up where you left off across your enrolled{' '}
            {t('course.plural', 'Courses').toLowerCase()}.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          shape={theme.components.buttonVariant}
        >
          <Link href={withBasePath(basePath, '/courses')}>
            Explore Catalog
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <Card variant={theme.components.cardVariant}>
          <CardHeader className="pb-2">
            <CardDescription>Enrolled {t('course.plural', 'Courses')}</CardDescription>
            <CardTitle className="text-3xl">{stats.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card variant={theme.components.cardVariant}>
          <CardHeader className="pb-2">
            <CardDescription>Completed</CardDescription>
            <CardTitle className="flex items-center gap-2 text-3xl">
              {stats.completed}
              <Award className="h-5 w-5 text-primary" />
            </CardTitle>
          </CardHeader>
        </Card>
        <Card variant={theme.components.cardVariant}>
          <CardHeader className="pb-2">
            <CardDescription>Average Progress</CardDescription>
            <CardTitle className="text-3xl">{stats.avgProgress}%</CardTitle>
          </CardHeader>
        </Card>
      </section>

      {error ? (
        <div className="mt-8 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {validEnrollments.length === 0 ? (
        <Card
          variant={theme.components.cardVariant}
          className="mt-10 border-dashed text-center"
        >
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <BookOpen className="h-6 w-6" />
            </div>
            <CardTitle>No active enrollments yet</CardTitle>
            <CardDescription>
              Browse the academy catalog and start your first{' '}
              {t('course.singular', 'Course').toLowerCase()}.
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            <Button asChild shape={theme.components.buttonVariant}>
              <Link href={withBasePath(basePath, '/courses')}>
                Browse {t('course.plural', 'Courses')}
              </Link>
            </Button>
          </CardFooter>
        </Card>
      ) : (
        <section className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {validEnrollments.map((enrollment) => {
            const course = enrollment.course_id;
            if (!course) return null;

            const pct = Math.max(
              0,
              Math.min(100, Math.round(enrollment.progress_percent || 0)),
            );
            const isCompleted =
              enrollment.status === 'completed' || pct >= 100;
            const isCoursePrivate =
              Boolean(course.status) && course.status !== 'published';

            return (
              <Card
                key={enrollment._id}
                variant={theme.components.cardVariant}
                className="flex flex-col justify-between overflow-hidden transition-shadow hover:shadow-md"
              >
                <div>
                  {course.thumbnail_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className="aspect-video w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-video w-full items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-accent/20 text-primary">
                      <BookOpen className="h-10 w-10" />
                    </div>
                  )}

                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">
                        {course.category || 'Course'}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        {isCoursePrivate ? (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" />
                            Private
                          </Badge>
                        ) : null}
                        <Badge variant={isCompleted ? 'default' : 'outline'}>
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Completed
                            </span>
                          ) : (
                            'In Progress'
                          )}
                        </Badge>
                      </div>
                    </div>
                    <CardTitle className="mt-2 line-clamp-2 text-lg">
                      {course.title}
                    </CardTitle>
                    {course.subtitle ? (
                      <CardDescription className="line-clamp-2">
                        {course.subtitle}
                      </CardDescription>
                    ) : null}
                  </CardHeader>

                  <CardContent className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {enrollment.completed_lessons_count} /{' '}
                        {course.total_lessons} {t('lesson.plural', 'Lessons')}
                      </span>
                      <span className="font-semibold text-foreground">
                        {pct}%
                      </span>
                    </div>
                    <Progress value={pct} />
                  </CardContent>
                </div>

                <CardFooter className="flex flex-col gap-2">
                  {isCoursePrivate ? (
                    <Button
                      type="button"
                      disabled
                      className="w-full"
                      variant="outline"
                      shape={theme.components.buttonVariant}
                      title="This course is currently private and closed for learning."
                    >
                      <Lock className="mr-2 h-4 w-4" />
                      Course is Private
                    </Button>
                  ) : (
                    <Button
                      asChild
                      className="w-full"
                      variant={isCompleted ? 'outline' : 'default'}
                      shape={theme.components.buttonVariant}
                    >
                      <Link href={withBasePath(basePath, `/learn/${course.slug}`)}>
                        <PlayCircle className="mr-2 h-4 w-4" />
                        {isCompleted
                          ? 'Review Course'
                          : pct > 0
                            ? 'Continue Learning'
                            : 'Start Learning'}
                      </Link>
                    </Button>
                  )}

                  {isCompleted ? (
                    (() => {
                      const earnedCert = certByCourseId.get(course._id);
                      if (earnedCert) {
                        return (
                          <div className="flex w-full gap-2">
                            <Button
                              type="button"
                              size="sm"
                              className="flex-1"
                              shape={theme.components.buttonVariant}
                              onClick={() =>
                                handleDownloadPdf(earnedCert.credentialId)
                              }
                            >
                              <Download className="mr-1.5 h-3.5 w-3.5" />
                              Certificate PDF
                            </Button>
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              shape={theme.components.buttonVariant}
                            >
                              <Link
                                href={withBasePath(
                                  basePath,
                                  `/verify/${earnedCert.credentialId}`,
                                )}
                                target="_blank"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          </div>
                        );
                      }
                      return (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full"
                          disabled={claimingCourseId === course._id}
                          shape={theme.components.buttonVariant}
                          onClick={() => handleClaimCertificate(course._id)}
                        >
                          <Award className="mr-1.5 h-3.5 w-3.5" />
                          {claimingCourseId === course._id
                            ? 'Generating PDF...'
                            : 'Claim Certificate'}
                        </Button>
                      );
                    })()
                  ) : null}
                </CardFooter>
              </Card>
            );
          })}
        </section>
      )}

      {certificates.length > 0 ? (
        <section className="mt-12 space-y-4 border-t border-border pt-10">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-primary" />
            <h2 className="font-heading text-xl font-bold text-foreground">
              Earned Certificates ({certificates.length})
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {certificates.map((cert) => (
              <Card key={cert.id} variant={theme.components.cardVariant}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-xs">
                      {cert.credentialId}
                    </Badge>
                    <Badge variant={cert.revoked ? 'outline' : 'default'}>
                      {cert.revoked ? 'Revoked' : 'Verified'}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2 text-base">
                    {cert.courseTitle}
                  </CardTitle>
                  <CardDescription>
                    Issued {new Date(cert.issuedAt).toLocaleDateString()}
                  </CardDescription>
                </CardHeader>
                <CardFooter className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    shape={theme.components.buttonVariant}
                    onClick={() => handleDownloadPdf(cert.credentialId)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Download PDF
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    shape={theme.components.buttonVariant}
                  >
                    <Link
                      href={withBasePath(
                        basePath,
                        `/verify/${cert.credentialId}`,
                      )}
                      target="_blank"
                    >
                      Verify Link
                      <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
