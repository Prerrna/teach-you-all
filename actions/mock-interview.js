"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

function parseJSONObject(text) {
  const cleaned = text.replace(/```(?:json)?\n?/g, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error("No JSON object found in AI response");
  }
  return JSON.parse(match[0]);
}

/**
 * Step 1: Generate mock interview questions
 */
export async function generateMockInterview(formData) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  let form;
  if (formData) {
    form = {
      type: formData.type || "technical",
      industry: formData.industry || "",
      role: formData.role || "",
      project: formData.project || "",
      experience: Number(formData.experience) || 0,
      skills: Array.isArray(formData.skills) ? formData.skills : [],
      numQuestions: Number(formData.numQuestions) || 5,
    };
  } else {
    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });
    if (!user) throw new Error("User not found");

    const latestForm = await db.interviewForm.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    if (!latestForm) throw new Error("No interview form found");
    form = {
      type: latestForm.type,
      industry: latestForm.industry || "",
      role: latestForm.role || "",
      project: latestForm.project || "",
      experience: latestForm.experience,
      skills: latestForm.skills || [],
      numQuestions: latestForm.numQuestions,
    };
  }

  const prompt = `You are a highly experienced professional interviewer with expertise in conducting real-world interviews.

Generate a ${form.type} mock interview with ${form.numQuestions} realistic and challenging questions for a ${form.industry} role: ${form.role}.
The candidate has ${form.experience} years of professional experience, has worked on a project (${form.project}), ${
    form.skills.length
      ? `and possesses strong skills in ${form.skills.join(", ")}.`
      : ""
  }

---

### Objective
You must generate realistic, conversational interview questions and corresponding ideal answers based on the provided form data.

---

### Rules & Structure

#### 1. Interview Type Rules
- If ${form.type} = "behavioral":
  - Ask HR-style, real-world questions testing communication, teamwork, leadership, adaptability, decision-making, and conflict resolution.
  - The first question must always be: "Tell me about yourself."

- If ${form.type} = "technical":
  - Ask only technical questions related to ${form.skills.join(", ")}, ${form.role}, and ${form.industry}.
  - Then, follow the Question Composition rule below.
  - The first question must always be: "Tell me about yourself."

- If ${form.type} = "coding":
  - Ask only coding questions (no theory or HR) from ${form.skills.join(", ")}.
  - Do not include "Tell me about yourself", behavioral, or project-based questions.

#### 2. Question Composition
- If "${form.project}" is provided and not empty:
  - Maintain a 70:30 ratio:
    - 70% skill-based or fundamental questions derived from ${form.skills.join(", ")}, ${form.role}, and ${form.industry}.
    - 30% project-based or scenario-driven questions focused on ${form.project}.
- Else:
  - Ask only skill-based or fundamental questions derived from ${form.skills.join(", ")}, ${form.role}, and ${form.industry}.

#### 3. Question Count Rules
- If ${form.numQuestions} > 9:
  - Include 1-2 simple short coding or problem-solving questions.
  - These must clearly state: "Please write or explain your approach to..."

#### 4. Tone & Style
- Questions must sound natural, professional, and conversational — like an actual interviewer.
- Avoid robotic, repetitive, or exam-style phrasing.
- Maintain logical flow and engagement throughout the interview.

#### 5. Answer Quality
- For every question, generate an "idealAnswer" that reflects a strong, concise, and realistic response from a well-prepared candidate.
- Answers should be clear, relevant, and specific to the question.

#### 6. Output Format
Return ONLY valid JSON, with no extra commentary, explanations, or markdown:

{
  "questions": [
    {
      "question": "string",
      "idealAnswer": "string"
    }
  ]
}
`;

  try {
    const result = await model.generateContent(prompt);
    const mock = parseJSONObject(result.response.text());

    if (!Array.isArray(mock.questions) || mock.questions.length === 0) {
      throw new Error("AI did not return valid mock interview questions");
    }

    return mock.questions;
  } catch (error) {
    console.error("Error generating mock interview:", error);
    throw new Error("Failed to generate mock interview questions");
  }
}

/**
 * Step 2: Evaluate and save mock interview results
 */
export async function saveMockInterviewResult(questions, userAnswers) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("Questions must be a non-empty array");
  }

  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });
  if (!user) throw new Error("User not found");

  const safeAnswers = Array.isArray(userAnswers) ? userAnswers : [];

  const evaluated = questions.map((q, idx) => ({
    question: q.question,
    idealAnswer: q.idealAnswer || "",
    userAnswer: safeAnswers[idx] || "",
  }));

  const feedbackPrompt = `
  The candidate answered the following mock interview questions:

  ${evaluated
    .map(
      (q, i) => `
      Q${i + 1}: ${q.question}
      Ideal Answer: ${q.idealAnswer}
      Candidate Answer: ${q.userAnswer}
      `
    )
    .join("\n\n")}

  Task:
  - Provide short, specific feedback for each answer (1-2 sentences) in the "feedback" array matching the order of questions.
  - Suggest ONE overall improvement tip (max 5 sentences) based on Communication, Technical Skills, and Problem Solving.
  - Evaluate whether each answer is satisfactory/correct as a boolean in the "isCorrect" array matching the order of questions.
  - Give an overall numeric score from 0 to 100 in "interviewscore".

  Return strictly valid JSON with no extra text or markdown:
  {
    "feedback": ["string"],
    "improvementTip": "string",
    "isCorrect": [true],
    "interviewscore": 0
  }
  `;

  let feedbackData = {
    feedback: [],
    improvementTip: null,
    isCorrect: [],
    interviewscore: 0,
  };

  try {
    const feedbackResult = await model.generateContent(feedbackPrompt);
    const parsed = parseJSONObject(feedbackResult.response.text());
    feedbackData = {
      feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
      improvementTip:
        typeof parsed.improvementTip === "string"
          ? parsed.improvementTip
          : null,
      isCorrect: Array.isArray(parsed.isCorrect) ? parsed.isCorrect : [],
      interviewscore: Number.isFinite(Number(parsed.interviewscore))
        ? Math.min(100, Math.max(0, Number(parsed.interviewscore)))
        : 0,
    };
  } catch (error) {
    console.error("Error generating feedback:", error);
  }

  const finalResults = evaluated.map((q, i) => ({
    ...q,
    feedback: feedbackData.feedback[i] || null,
    isCorrect: Boolean(feedbackData.isCorrect[i]),
  }));

  const computedFallbackScore = finalResults.length
    ? (finalResults.filter((q) => q.isCorrect).length / finalResults.length) *
      100
    : 0;
  const finalScore = Number.isFinite(feedbackData.interviewscore)
    ? feedbackData.interviewscore
    : computedFallbackScore;

  try {
    const assessment = await db.mockInterviewAssessment.create({
      data: {
        userId: user.id,
        questions: finalResults,
        category: "Mock Interview",
        improvementTip: feedbackData.improvementTip,
        interviewscore: finalScore,
      },
    });

    return assessment;
  } catch (error) {
    console.error("Error saving mock interview result:", error);
    throw new Error("Failed to save mock interview result");
  }
}

/**
 * Step 3: Get all mock interview assessments
 */
export async function getMockInterviews() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });
  if (!user) throw new Error("User not found");

  try {
    return await db.mockInterviewAssessment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
  } catch (error) {
    console.error("Error fetching mock interviews:", error);
    throw new Error("Failed to fetch mock interview results");
  }
}
