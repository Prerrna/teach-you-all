import React from "react";
import Overview from "./_components/overview";
import { getMockInterviews } from "@/actions/mock-interview";

const AiInterviewPage = async () => {
  let mockAssessments = [];
  try {
    mockAssessments = await getMockInterviews();
  } catch (error) {
    console.error("Failed to fetch mock interviews:", error);
  }

  return (
    <div>
      <Overview mockAssessments={mockAssessments} />
    </div>
  );
};

export default AiInterviewPage;
