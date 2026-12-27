import { NextResponse } from "next/server";
import { saveMockInterviewResult } from "@/actions/mock-interview";

export async function POST(req) {
  try {
    const body = await req.json();

    if (!Array.isArray(body?.questions) || body.questions.length === 0) {
      return NextResponse.json(
        { error: "Questions must be a non-empty array" },
        { status: 400 }
      );
    }

    const result = await saveMockInterviewResult(
      body.questions,
      Array.isArray(body.answers) ? body.answers : []
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("Mock interview API error:", error);
    const status = error.message === "Unauthorized" ? 401 : 500;
    return NextResponse.json(
      { error: error.message || "Failed to save mock interview result" },
      { status }
    );
  }
}
