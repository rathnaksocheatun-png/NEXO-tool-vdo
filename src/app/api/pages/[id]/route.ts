import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "DELETE /api/pages/[id]" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await prisma.facebookPage.deleteMany({
    where: { id, userId: user.id },
  });

  if (deleted.count === 0) {
    return NextResponse.json({ error: "Page not found." }, { status: 404 });
  }

  logAudit("PAGE_DISCONNECT", { userId: user.id, ip, outcome: "ok", meta: { pageRecordId: id } });
  return NextResponse.json({ ok: true });
}

