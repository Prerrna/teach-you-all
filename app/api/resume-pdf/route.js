import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { marked } from "marked";

function sanitizeRenderedHtml(html) {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<(iframe|object|embed|link|meta|style)[\s\S]*?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

export async function POST(req) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const markdown = typeof body?.markdown === "string" ? body.markdown : "";
    if (!markdown.trim()) {
      return NextResponse.json(
        { error: "No markdown provided" },
        { status: 400 }
      );
    }

    const rawHtml = marked.parse(markdown, { async: false });
    const htmlContent = sanitizeRenderedHtml(rawHtml || "");

    const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Resume</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.45; color: #000; padding: 20px; }
      h1 { font-size: 18pt; font-weight: bold; }
      h2 { font-size: 13pt; font-weight: bold; margin-bottom: 8pt; border-bottom: 1px solid #000; padding-bottom: 3px; }
      h3 { font-size: 11.5pt; font-weight: bold; }
      code { background: #f4f4f4; padding: 2px 4px; border-radius: 4px; }
      pre { background: #f4f4f4; padding: 10px; border-radius: 6px; overflow-x: auto; }
    </style>
  </head>
  <body>${htmlContent}</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
      },
    });
  } catch (err) {
    console.error("Resume HTML render error:", err);
    return NextResponse.json(
      { error: "Failed to render resume" },
      { status: 500 }
    );
  }
}
