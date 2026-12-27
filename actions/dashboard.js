"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash",
});

const VALID_DEMAND_LEVELS = new Set(["HIGH", "MEDIUM", "LOW"]);
const VALID_MARKET_OUTLOOKS = new Set(["POSITIVE", "NEUTRAL", "NEGATIVE"]);

const DEFAULT_INSIGHTS = {
  salaryRanges: [],
  growthRate: 0,
  demandLevel: "MEDIUM",
  topSkills: [],
  marketOutlook: "NEUTRAL",
  keyTrends: [],
  recommendedSkills: [],
};

function normalizeInsights(raw) {
  const demandLevel = VALID_DEMAND_LEVELS.has(raw?.demandLevel)
    ? raw.demandLevel
    : "MEDIUM";
  const marketOutlook = VALID_MARKET_OUTLOOKS.has(raw?.marketOutlook)
    ? raw.marketOutlook
    : "NEUTRAL";
  const growthRate = Number(raw?.growthRate);

  return {
    salaryRanges: Array.isArray(raw?.salaryRanges) ? raw.salaryRanges : [],
    growthRate: Number.isFinite(growthRate) ? growthRate : 0,
    demandLevel,
    topSkills: Array.isArray(raw?.topSkills) ? raw.topSkills : [],
    marketOutlook,
    keyTrends: Array.isArray(raw?.keyTrends) ? raw.keyTrends : [],
    recommendedSkills: Array.isArray(raw?.recommendedSkills)
      ? raw.recommendedSkills
      : [],
  };
}

export const generateAIInsights = async (industry) => {
  if (!industry) {
    return DEFAULT_INSIGHTS;
  }

  const prompt = `
    Analyze the current state of the ${industry} industry and provide insights in ONLY the following JSON format without any additional notes or explanations:
    {
      "salaryRanges": [
        { "role": "string", "min": number, "max": number, "median": number, "location": "string" }
      ],
      "growthRate": number,
      "demandLevel": "HIGH" | "MEDIUM" | "LOW",
      "topSkills": ["skill1", "skill2"],
      "marketOutlook": "POSITIVE" | "NEUTRAL" | "NEGATIVE",
      "keyTrends": ["trend1", "trend2"],
      "recommendedSkills": ["skill1", "skill2"]
    }

    IMPORTANT: Return ONLY the JSON. No additional text, notes, or markdown formatting.
    Include at least 5 common roles for salary ranges.
    Growth rate should be a percentage.
    Include at least 5 skills and trends.
  `;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const cleanedText = text.replace(/```(?:json)?\n?/g, "").trim();
    const match = cleanedText.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error("No JSON object found in AI response");
    }
    const parsed = JSON.parse(match[0]);
    return normalizeInsights(parsed);
  } catch (e) {
    console.error("AI insights generation failed:", e.message);
    return DEFAULT_INSIGHTS;
  }
};

export async function getIndustryInsights() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
    include: { industryInsight: true },
  });

  if (!user) throw new Error("User not found");
  if (!user.industry) throw new Error("User has not completed onboarding");

  if (user.industryInsight) return user.industryInsight;

  const insights = await generateAIInsights(user.industry);

  const industryInsight = await db.industryInsight.upsert({
    where: { industry: user.industry },
    update: {},
    create: {
      industry: user.industry,
      ...insights,
      nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return industryInsight;
}
