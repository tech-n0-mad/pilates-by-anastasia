import { storedAdminError } from "@/lib/admin-diagnostic";
import { requireDb, type RuntimeEnv } from "@/lib/runtime-env";

export type SystemJobName = "calendar_sync" | "reminders" | "data_retention";
export type SystemJobStatus = "ok" | "error" | "skipped";

export async function recordSystemJob(
  env: RuntimeEnv,
  name: SystemJobName,
  status: SystemJobStatus,
  startedAt: number,
  summary?: string,
  error?: unknown,
): Promise<void> {
  const lastError = error ? storedAdminError(error, "jobUnknown") : null;
  await requireDb(env).prepare(
    `INSERT INTO system_jobs (name, status, last_run_at, duration_ms, summary, last_error)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET status = excluded.status, last_run_at = excluded.last_run_at,
       duration_ms = excluded.duration_ms, summary = excluded.summary, last_error = excluded.last_error`,
  ).bind(name, status, Date.now(), Date.now() - startedAt, summary ?? null, lastError).run();
}
