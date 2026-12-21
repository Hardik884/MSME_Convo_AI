import { errorResponse, requireMember } from "@/lib/supabase/server";
import { handleDocumentRequest } from "@/lib/ai/document-request";
import { SHARED_ORG_ID } from "@/lib/workspace";

export const maxDuration = 60;

/** Team library: reads a document shared by everyone (schemes, playbooks, supplier lists). */
export async function POST(req: Request) {
  try {
    const db = await requireMember();
    const { doc, result } = await handleDocumentRequest(db, await req.json().catch(() => null), { orgId: SHARED_ORG_ID });
    return Response.json({ document_id: doc.id, summary: result.summary });
  } catch (err) {
    return errorResponse(err);
  }
}
