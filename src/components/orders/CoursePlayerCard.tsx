"use client";

import { BookOpen, CheckCircle2, Circle, ExternalLink, PlayCircle } from "lucide-react";
import { useState } from "react";

export interface CourseLessonViewItem {
  id: string;
  title: string;
  durationMin?: number;
  videoUrl?: string | null;
  notes?: string;
}

interface CoursePlayerCardProps {
  courseTitle: string;
  lessons: CourseLessonViewItem[];
}

export function CoursePlayerCard({ courseTitle, lessons }: CoursePlayerCardProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  if (lessons.length === 0) return null;

  const currentLesson = lessons[activeIndex] ?? lessons[0];
  const progressPct = Math.round((completedIds.length / lessons.length) * 100);

  function toggleCompleted(lessonId: string) {
    setCompletedIds((prev) =>
      prev.includes(lessonId) ? prev.filter((id) => id !== lessonId) : [...prev, lessonId]
    );
  }

  return (
    <section
      aria-label="Course curriculum player"
      className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-primary">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Course Classroom</span>
          </p>
          <h2 className="mt-1 text-lg font-semibold text-foreground">{courseTitle}</h2>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right font-mono text-xs">
            <span className="font-semibold text-foreground">
              {completedIds.length}/{lessons.length}
            </span>{" "}
            <span className="text-muted-foreground">lessons ({progressPct}%)</span>
          </div>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-subtle border border-border">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full bg-verified transition-all duration-200"
            />
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]">
        <nav aria-label="Course lessons" className="space-y-2">
          {lessons.map((lesson, idx) => {
            const isCurrent = idx === activeIndex;
            const isDone = completedIds.includes(lesson.id);
            return (
              <button
                key={lesson.id}
                type="button"
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => setActiveIndex(idx)}
                className={
                  isCurrent
                    ? "flex w-full items-start gap-2.5 rounded-2xl border-2 border-primary bg-surface-subtle p-3 text-left"
                    : "flex w-full items-start gap-2.5 rounded-2xl border border-border bg-background p-3 text-left hover:bg-surface-subtle"
                }
              >
                {isDone ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
                ) : (
                  <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground">
                    {idx + 1}. {lesson.title}
                  </p>
                  {lesson.durationMin ? (
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {lesson.durationMin} min
                    </p>
                  ) : null}
                </div>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface-subtle p-5">
          <div>
            <p className="font-mono text-[11px] font-medium text-muted-foreground">
              Lesson {activeIndex + 1} of {lessons.length}
            </p>
            <h3 className="mt-1 text-base font-semibold text-foreground">{currentLesson.title}</h3>

            {currentLesson.notes ? (
              <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                {currentLesson.notes}
              </p>
            ) : null}

            {currentLesson.videoUrl ? (
              <a
                href={currentLesson.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <span>Watch / Open Lesson Material</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : null}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => toggleCompleted(currentLesson.id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:border-primary"
            >
              {completedIds.includes(currentLesson.id) ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                  <span>Completed</span>
                </>
              ) : (
                <>
                  <Circle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>Mark Complete</span>
                </>
              )}
            </button>

            {activeIndex < lessons.length - 1 ? (
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => prev + 1)}
                className="inline-flex min-h-[40px] items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background"
              >
                Next Lesson
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
