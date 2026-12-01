import { z } from "zod";

const inputSchema = z.object({ text: z.string().trim().min(1).max(10_000) });

export async function POST(request: Request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ message: "Send the request as JSON." }, { status: 415 });
  }

  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json({ message: "Enter text with 10,000 characters or fewer." }, { status: 400 });
  }

  const form = new FormData();
  form.set("text", input.data.text);
  form.set("voice_url", "alba");

  try {
    const audio = await fetch("http://127.0.0.1:8000/tts", {
      method: "POST",
      body: form,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    });
    if (audio.ok && audio.body && audio.headers.get("Content-Type") === "audio/wav") {
      const wav = await audio.arrayBuffer();
      if (wav.byteLength > 44) {
        const header = Buffer.from(wav, 0, 44);
        if (header.toString("ascii", 0, 4) === "RIFF" &&
            header.toString("ascii", 8, 12) === "WAVE" &&
            header.toString("ascii", 36, 40) === "data") {
          // Pocket TTS uses placeholder lengths while it streams audio.
          header.writeUInt32LE(wav.byteLength - 8, 4);
          header.writeUInt32LE(wav.byteLength - 44, 40);
          return new Response(wav, {
            headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
          });
        }
      }
    } else {
      await audio.body?.cancel();
    }
  } catch {
    // The client uses the browser voice when the local service is unavailable.
  }

  return Response.json({ message: "Pocket TTS is unavailable." }, { status: 503 });
}
