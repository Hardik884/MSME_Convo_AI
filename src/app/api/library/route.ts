import { errorResponse, HttpError, requireUser } from "@/lib/supabase/server";
import { handleDocumentRequest } from "@/lib/ai/document-request";

export const maxDuration = 60;

/** Team library: reads a document shared by the whole organisation (schemes, playbooks, supplier lists). */
export async function POST(req: Request) {
  try {
    const { db, user } = await requireUser();
    const { data: member } = await db.from("members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (!member) throw new HttpError(403, "You are not part of an organisation.");
    const { doc, result } = await handleDocumentRequest(db, await req.json().catch(() => null), { orgId: member.org_id });
    return Response.json({ document_id: doc.id, summary: result.summary });
  } catch (err) {
    return errorResponse(err);
  }
}
