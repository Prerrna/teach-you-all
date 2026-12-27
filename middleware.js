import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/resume(.*)",
  "/interview(.*)",
  "/ai-Interview(.*)",
  "/ai-cover-letter(.*)",
  "/onboarding(.*)",
]);

const hasClerkKeys = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
);

const fallbackMiddleware = (req) => {
  if (isProtectedRoute(req)) {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
};

export default hasClerkKeys
  ? clerkMiddleware(async (auth, req) => {
      if (isProtectedRoute(req) && !(await auth()).userId) {
        const url = new URL("/", req.url);
        return NextResponse.redirect(url);
      }
      return NextResponse.next();
    })
  : fallbackMiddleware;

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
