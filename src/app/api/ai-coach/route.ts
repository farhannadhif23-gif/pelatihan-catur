import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSession } from "@/lib/auth";
import type { MoveAnalysis } from "@/types/ssci";

interface AiCoachRequestBody {
  mode: "move" | "summary";
  studentName?: string;
  analysis?: MoveAnalysis;
  history?: MoveAnalysis[];
  gameResultText?: string;
}

function buildOfflineFallback(body: AiCoachRequestBody): {
  headline: string;
  explanation: string;
  tip: string;
  provider: "local-engine";
} {
  const name = body.studentName ? body.studentName.split(" ")[0] : "Juara";

  if (body.mode === "summary") {
    const history = body.history ?? [];
    const blunders = history.filter(
      (h) => h.classification === "Blunder" || h.classification === "Kesalahan"
    );
    const bestMoves = history.filter(
      (h) => h.classification === "Langkah Terbaik"
    );

    const headline =
      blunders.length === 0
        ? `Hebat banget, ${name}! Permainanmu sangat solid!`
        : `Bagus, ${name}! Ada ${blunders.length} momen penting yang bisa kita pelajari.`;

    const keyMoments = blunders
      .slice(0, 2)
      .map(
        (b, idx) =>
          `${idx + 1}) Saat langkah ${b.moveSan} (${b.classification}): ${
            b.facts[0] ?? "Posisi jadi terbuka."
          } Alternatif lebih kuat adalah ${b.bestMoveSan}.`
      )
      .join(" ");

    return {
      headline,
      explanation: `${
        body.gameResultText ? `${body.gameResultText}. ` : ""
      }Kamu mencetak ${bestMoves.length} Langkah Terbaik di partai ini. ${
        keyMoments ||
        "Kamu menjaga semua buah caturmu dengan rapi dan konsisten!"
      }`,
      tip:
        blunders.length > 0
          ? "Tips Pipo: Sebelum melangkah, selalu lakukan 'Cek 3 Detik' — apakah ada buahku yang tidak dijaga setelah langkah ini?"
          : "Tips Pipo: Kamu sudah siap naik menantang Bot dengan level ELO lebih tinggi!",
      provider: "local-engine",
    };
  }

  const a = body.analysis;
  if (!a) {
    return {
      headline: "Coach Pipo siap membantu!",
      explanation: "Lakukan satu langkah di papan terlebih dahulu agar aku bisa menganalisisnya.",
      tip: "Coba perhatikan pusat papan dan keamanan Rajamu.",
      provider: "local-engine",
    };
  }

  const factText = a.facts.join(" ");
  if (a.classification === "Langkah Terbaik" || a.classification === "Langkah Bagus") {
    return {
      headline: `${a.classification}! (${a.moveSan})`,
      explanation: `Keren, ${name}! ${factText}`,
      tip: "Pertahankan fokusmu — selalu perhatikan rencana balasan lawan di langkah berikutnya.",
      provider: "local-engine",
    };
  }

  return {
    headline: `Waduh, ${a.moveSan} termasuk ${a.classification}!`,
    explanation: `Tenang ${name}, salah itu bagian dari belajar. ${factText}`,
    tip: `Coba tombol 'Undo' lalu lihat apa yang terjadi kalau kamu memainkan ${a.bestMoveSan}!`,
    provider: "local-engine",
  };
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sesi login diperlukan untuk menggunakan AI Coach Pipo." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as AiCoachRequestBody;
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json(buildOfflineFallback(body));
    }

    const ai = new GoogleGenAI({ apiKey });

    const systemPrompt = `Kamu adalah Coach Pipo, maskot pelatih catur virtual dari Sekolah Satya Catur Indonesia (SSCI) untuk murid usia 6-15 tahun.
Aturan KETAT anti-halusinasi:
1. DILARANG mengarang langkah catur baru di luar fakta engine yang diberikan.
2. Gunakan Bahasa Indonesia santai, hangat, menyemangati, dan mudah dipahami anak SD-SMP.
3. Gunakan istilah catur lokal + internasional bila relevan (misal: Garpu/Fork, Paku/Pin, Skakmat).
4. Jawab dalam format JSON murni: {"headline": "...", "explanation": "... (maks 3 kalimat)", "tip": "... (1 kalimat aksi konkret)"}.`;

    const userPrompt =
      body.mode === "move" && body.analysis
        ? `Murid: ${body.studentName ?? "Murid SSCI"}
Langkah dimainkan: ${body.analysis.moveSan} (${body.analysis.classification})
Langkah terbaik engine: ${body.analysis.bestMoveSan}
Variasi lanjutan engine (PV): ${body.analysis.pvSan.join(" -> ")}
Perubahan evaluasi: ${body.analysis.deltaCp} centipawn
Fakta taktis terverifikasi: ${body.analysis.facts.join(" | ")}
Jelaskan kepada murid mengapa langkah ini ${body.analysis.classification} dan apa pelajarannya.`
        : `Murid: ${body.studentName ?? "Murid SSCI"}
Hasil game: ${body.gameResultText ?? "Selesai"}
Ringkasan langkah: ${JSON.stringify(
            (body.history ?? []).slice(-12).map((h) => ({
              move: h.moveSan,
              class: h.classification,
              best: h.bestMoveSan,
              facts: h.facts,
            }))
          )}
Buat ringkasan evaluasi ramah anak menyoroti 1 hal bagus & maksimal 2 momen blunder untuk diperbaiki.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        { role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] },
      ],
      config: {
        responseMimeType: "application/json",
        temperature: 0.4,
      },
    });

    const raw = response.text?.trim();
    if (raw) {
      const parsed = JSON.parse(raw) as {
        headline?: string;
        explanation?: string;
        tip?: string;
      };
      if (parsed.headline && parsed.explanation) {
        return NextResponse.json({
          headline: parsed.headline,
          explanation: parsed.explanation,
          tip: parsed.tip ?? "Terus berlatih setiap hari ya!",
          provider: "gemini-2.5-flash",
        });
      }
    }

    return NextResponse.json(buildOfflineFallback(body));
  } catch {
    return NextResponse.json({
      headline: "Analisis Cepat Coach Pipo",
      explanation:
        "Perhatikan kembali keamanan buahmu dan cek langkah alternatif terbaik yang disarankan papan.",
      tip: "Gunakan tombol Hint atau Undo untuk membandingkan langkah terbaik!",
      provider: "local-engine",
    });
  }
}
