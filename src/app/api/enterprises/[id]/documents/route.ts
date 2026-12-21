import { errorResponse, requireMember } from "@/lib/supabase/server";
import { handleDocumentRequest } from "@/lib/ai/document-request";
import { touchEnterprise } from "@/lib/ai/memory";

// Reading a long PDF or voice note can take a while.
export const maxDuration = 60;

/** Document ingestion: reads an uploaded file or web link and adds it to the enterprise record. */
export async function POST(req: Request, ctx: RouteContext<"/api/enterprises/[id]/documents">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const { doc, result: r } = await handleDocumentRequest(db, await req.json().catch(() => null), { enterpriseId: id });

    const lines = [
      `I've read **${doc.name}**${r.docType ? ` (${r.docType})` : ""}.`,
      r.summary,
      r.factCount || r.proposalCount
        ? `I added ${r.factCount} fact${r.factCount === 1 ? "" : "s"} to the record${
            r.proposalCount ? ` and proposed ${r.proposalCount} profile update${r.proposalCount === 1 ? "" : "s"} for your review` : ""
          }. You can now ask me questions about it.`
        : "You can now ask me questions about it.",
    ];
    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content: lines.filter(Boolean).join("\n\n"),
        metadata: { kind: "document", document_id: doc.id },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ document_id: doc.id, message, proposalCount: r.proposalCount });
  } catch (err) {
    return errorResponse(err);
  }
}
