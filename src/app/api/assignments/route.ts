import { NextRequest, NextResponse } from "next/server";
import { createAssignment, processAssignment } from "@/lib/processor";
import type { AssignmentInput } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AssignmentInput;

    if (!body.topic?.trim()) {
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    }
    if (!body.sections?.length) {
      return NextResponse.json({ error: "At least one section is required" }, { status: 400 });
    }

    const assignment = createAssignment(body);

    // Fire and forget — background processing
    processAssignment(assignment.id).catch(console.error);

    return NextResponse.json({ id: assignment.id, status: "pending" }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/assignments]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
