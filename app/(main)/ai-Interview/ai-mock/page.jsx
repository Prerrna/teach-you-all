"use client";

import dynamic from "next/dynamic";
import { BarLoader } from "react-spinners";

const MockInterviewClient = dynamic(
  () => import("./_components/mock-interview-client"),
  {
    ssr: false,
    loading: () => <BarLoader width="100%" color="gray" />,
  }
);

export default function MockInterviewPage() {
  return <MockInterviewClient />;
}
