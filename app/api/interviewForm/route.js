import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";

// POST: Create new interview form
export async function POST(req) {
  try {
    const { userId: clerkUserId } = await auth();
    if (!clerkUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { clerkUserId },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const body = await req.json();
    const experience = Number(body.experience);
    const numQuestions = Number(body.numQuestions);

    if (!body.type || !Number.isFinite(experience) || experience < 0) {
      return NextResponse.json(
        { error: "Invalid interview form data" },
        { status: 400 }
      );
    }

    if (!Number.isFinite(numQuestions) || numQuestions < 1) {
      return NextResponse.json(
        { error: "Number of questions must be at least 1" },
        { status: 400 }
      );
    }

    const newForm = await db.interviewForm.create({
      data: {
        userId: user.id,
        type: body.type,
        industry: body.industry || "",
        role: body.role || "",
        project: body.project || "",
        experience: Math.floor(experience),
        skills: Array.isArray(body.skills) ? body.skills : [],
        numQuestions: Math.floor(numQuestions),
      },
    });

    return NextResponse.json(newForm, { status: 201 });
  } catch (err) {
    console.error("Failed to create interview form:", err);
    return NextResponse.json({ error: "Failed to create form" }, { status: 400 });
  }
}

// GET: Get all interview forms of the logged-in user
export async function GET() {
  try {
    const { userId: clerkUserId } = await auth();
    if (!clerkUserId) {
      return NextResponse.json(
        { status: "failed", message: "Unauthorized" },
        { status: 401 }
      );
    }

    const user = await db.user.findUnique({
      where: { clerkUserId },
    });
    if (!user) {
      return NextResponse.json(
        { status: "failed", message: "User not found" },
        { status: 404 }
      );
    }

    const forms = await db.interviewForm.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      { status: "success", forms, message: `${forms.length} forms found` },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to fetch interview forms:", error);
    return NextResponse.json(
      { status: "failed", message: "Failed to fetch forms" },
      { status: 500 }
    );
  }
}
