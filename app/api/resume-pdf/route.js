import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import puppeteer from "puppeteer";
import { marked } from "marked";

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeRenderedHtml(html) {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<(iframe|object|embed|link|meta|style)[\s\S]*?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

export async function POST(req) {
  let browser;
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
    const htmlContent = sanitizeRenderedHtml(rawHtml || escapeHtml(markdown));

    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            body { font-family: Arial, sans-serif; font-size: 12pt; line-height: 1.4; color: #000; padding: 20px; }
            h1 { font-size: 16pt; font-weight: bold; }
            h2 {
              font-size: 14pt;
              font-weight: bold;
              margin-bottom: 10pt;
              border-bottom: 1px solid #000;
              padding-bottom: 3px;
            }
            h3 { font-size: 13pt; font-weight: bold; }
            h4 { font-size: 12pt; font-weight: bold; }
            h5 { font-size: 11pt; font-weight: bold; }
            h6 { font-size: 10pt; font-weight: bold; }
            code { background: #f4f4f4; padding: 2px 4px; border-radius: 4px; }
            pre { background: #f4f4f4; padding: 10px; border-radius: 6px; overflow-x: auto; }
          </style>
        </head>
        <body>${htmlContent}</body>
      </html>
    `;

    browser = await puppeteer.launch({
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().startsWith("data:") || request.url() === "about:blank") {
        request.continue();
      } else {
        request.abort();
      }
    });
    await page.setContent(html, { waitUntil: "domcontentloaded" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "15mm", bottom: "15mm", left: "15mm", right: "15mm" },
    });

    return new NextResponse(pdfBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=resume.pdf",
      },
    });
  } catch (err) {
    console.error("PDF generation error:", err);
    return NextResponse.json(
      { error: "Failed to generate PDF" },
      { status: 500 }
    );
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
