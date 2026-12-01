import { createGoogleGenerativeAI, type GoogleLanguageModelOptions } from "@ai-sdk/google";
import { generateText, tool } from "ai";
import { z } from "zod";
import { navigationTargets } from "../../../workspace/pixie/companion-navigation";

const message = z.string().trim().min(1).max(1500);
const requestSchema = z.object({
  question: message,
  previous: message.optional(),
  hasProject: z.boolean(),
  hasPackage: z.boolean(),
});

const navigationSchema = z.object({
  target: z.enum(navigationTargets),
  projectQuery: z.string().trim().min(1).max(200).optional().describe("A project name or ID explicitly supplied by the user."),
  packageQuery: z.string().trim().min(1).max(512).optional().describe("A package name or ID explicitly supplied by the user."),
});

const navigateWorkspace = tool({
  description: "Open a workspace page, project, or procurement package tab.",
  inputSchema: navigationSchema,
});

export async function POST(request: Request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ message: "Send the request as JSON." }, { status: 415 });
  }
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  const requestOrigin = `${url.protocol}//${request.headers.get("Host")}`;
  if (origin && origin !== url.origin && origin !== requestOrigin) {
    return Response.json({ message: "Send this request from the PRISM workspace." }, { status: 403 });
  }

  const input = requestSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ message: "Enter a message with 1,500 characters or fewer." }, { status: 400 });

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return Response.json({ message: "Pixie needs a Gemini API key for this request." }, { status: 503 });

  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const result = await generateText({
      model: google("gemini-3.1-flash-lite"),
      providerOptions: {
        google: { thinkingConfig: { thinkingLevel: "minimal" } } satisfies GoogleLanguageModelOptions,
      },
      system: [
        "Route requests to navigate the PRISM procurement workspace. Never answer a question.",
        "Call navigate_workspace for requests to go to a page, show an existing record or tab, or open a view.",
        "Use home, projects, pinned, archived, or chats for workspace pages.",
        "Use packages for a project's procurement plan and documents for project documents.",
        "Use overview, plan, next-steps, timeline, comparables, or lessons for package tabs. Use plan for the current package’s procurement plan.",
        "Use record for an explicit request to open a named project or package without a specific tab.",
        "Copy only names or IDs from the user's messages into query fields. Leave a query out if the user refers to the current record.",
        "Use the previous request only when the question supplies a name or ID as a clarification.",
        "For research, analysis, drafting, edits, or unrelated questions, reply with REPORT and do not call any tool.",
      ].join("\n"),
      prompt: JSON.stringify(input.data),
      tools: { navigate_workspace: navigateWorkspace },
      maxOutputTokens: 256,
      maxRetries: 0,
      abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(3500)]),
    });

    const call = result.staticToolCalls[0];
    const intent = navigationSchema.safeParse(call?.input);
    return Response.json({ intent: intent.success ? intent.data : null });
  } catch {
    return Response.json({ message: "Pixie could not interpret the navigation request. Try again." }, { status: 502 });
  }
}
