import { getSessionOverrides } from "@/lib/class-sessions";
import { getRuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const overrides = await getSessionOverrides(getRuntimeEnv());
  return Response.json({
    cancelled: overrides
      .filter((session) => session.status === "cancelled")
      .map((session) => session.id),
  });
}
