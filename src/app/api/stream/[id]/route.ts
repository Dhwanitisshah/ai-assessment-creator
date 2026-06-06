import { NextRequest } from "next/server";
import { getEmitter, getAssignment } from "@/lib/store";
import type { ProgressEvent } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  const existing = getAssignment(id);

  const encoder = new TextEncoder();

  function send(data: ProgressEvent): Uint8Array {
    return encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
  }

  const stream = new ReadableStream({
    start(controller) {
      // If already done, send immediately
      if (existing?.status === "completed") {
        controller.enqueue(send({
          type: "completed",
          progress: 100,
          message: "Already complete",
          result: existing.result,
          aiProvider: existing.aiProvider,
        }));
        controller.close();
        return;
      }
      if (existing?.status === "failed") {
        controller.enqueue(send({ type: "failed", progress: 0, message: existing.error ?? "Failed", error: existing.error }));
        controller.close();
        return;
      }

      // Send current progress
      if (existing) {
        controller.enqueue(send({ type: "progress", progress: existing.progress, message: existing.progressMessage }));
      }

      const emitter = getEmitter(id);
      let closed = false;

      function onUpdate(event: ProgressEvent) {
        if (closed) return;
        try {
          controller.enqueue(send(event));
          if (event.type === "completed" || event.type === "failed") {
            closed = true;
            emitter.off("update", onUpdate);
            controller.close();
          }
        } catch {}
      }

      emitter.on("update", onUpdate);

      // Safety timeout — close after 5 min
      const timeout = setTimeout(() => {
        if (!closed) {
          closed = true;
          emitter.off("update", onUpdate);
          try { controller.close(); } catch {}
        }
      }, 300_000);

      // Cleanup when client disconnects
      const cleanup = () => {
        clearTimeout(timeout);
        emitter.off("update", onUpdate);
        closed = true;
      };
      _req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
