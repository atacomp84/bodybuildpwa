// Haftalık değerlendirme (Vercel sunucu fonksiyonu)
// Uygulama son 7 günün özetini ve erişim kodunu gönderir; Claude kısa bir Türkçe değerlendirme yazar.
// Gizli değerler depoda DEĞİL, Vercel → Settings → Environment Variables'ta durur:
//   ANTHROPIC_API_KEY  — Claude API anahtarı
//   ACCESS_CODE        — uygulamaya girilen erişim kodu
import Anthropic from "@anthropic-ai/sdk";
import { createHash, timingSafeEqual } from "node:crypto";

export const config = { maxDuration: 60 };

// Uygulamanın yayınlandığı adresler (GitHub Pages'ten çağrılabilmesi için CORS)
const ORIGINS = ["https://bodybuild.vercel.app", "https://atacomp84.github.io"];
const MAX_BODY = 20000; // karakter; bir haftalık özet bunun çok altında kalır

const SYSTEM = `Sen sakin ve cesaret verici bir antrenman koçusun. Kullanıcı yeni başlayan biri ve haftada 3 gün,
tüm vücut, makine ağırlıklı bir program yapıyor (A / B / C günleri). Sana son 7 günün verisi JSON olarak gelir.

Türkçe ve "siz" diliyle, en fazla 200 kelime yaz. Düz metin kullan: başlık için satır başında tek kelime ve iki nokta,
maddeler için "- ". Markdown işareti (#, **) kullanma.

Sıra:
Bu hafta: Neler iyi gitti; veriden somut örnekle (antrenman sayısı, yürüyüş, tamamlanan setler).
Gelişim: Kilo ve tekrar değişimi. "gecmis" alanında önceki kayıt yoksa bunu açıkça söyle; uydurma.
Gelecek hafta: En fazla 3 küçük, uygulanabilir öneri.

Kurallar:
- Hastalık, teşhis, tıbbi risk ya da belirti adı verme. Korkutucu, suçlayıcı ya da baskı kuran ifade kullanma.
- Kaçırılan antrenmanı normal karşıla; "gelmek yeter" yaklaşımını koru.
- Programın kurallarına uy: her sette 2-3 tekrar yedekte; tekrar aralığının üst sınırına ulaşınca 2,5 kg artır.
  Yeni hareket ya da program değişikliği önerme.
- Uyku veya kaygı cevabı zor bir günü gösteriyorsa bunu yargısız an; Hafif gün seçeneğini hatırlatabilirsin.
- Kullanıcı notunda ağrı ya da rahatsızlık geçiyorsa yalnızca sakin ve pratik öneri ver (ısınma, ağırlığı azaltma,
  Hafif gün); tıbbi yorum yapma.
- Veride olmayan bir şeyi varsayma.`;

const client = new Anthropic(); // ANTHROPIC_API_KEY ortam değişkeninden

// Sabit süreli karşılaştırma: kodun doğru harfleri zamanlamadan tahmin edilemesin
function sameCode(given, expected) {
  const a = createHash("sha256").update(String(given ?? "")).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Yalnızca POST" });

  if (!process.env.ANTHROPIC_API_KEY || !process.env.ACCESS_CODE) {
    return res.status(503).json({ error: "Sunucu henüz ayarlanmadı (API anahtarı ya da erişim kodu eksik)." });
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  if (!body || !sameCode(body.code, process.env.ACCESS_CODE)) {
    return res.status(401).json({ error: "Erişim kodu yanlış." });
  }
  const week = JSON.stringify(body.week ?? null);
  if (!body.week || week.length > MAX_BODY) {
    return res.status(400).json({ error: "Haftalık veri eksik ya da çok büyük." });
  }

  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-6",
      max_tokens: 16000,
      output_config: { effort: "medium" },
      // Güvenlik sınıflandırıcısı isteği geri çevirirse sunucu uygun modelle yeniden dener
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: `Son 7 günün verisi:\n${week}` }],
    });
    if (response.stop_reason === "refusal") {
      return res.status(502).json({ error: "Değerlendirme bu kez oluşturulamadı. Biraz sonra tekrar deneyin." });
    }
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) return res.status(502).json({ error: "Boş yanıt geldi. Tekrar deneyin." });
    return res.status(200).json({ text });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return res.status(502).json({ error: "API anahtarı geçersiz. Vercel'deki ANTHROPIC_API_KEY değerini kontrol edin." });
    } else if (error instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "Şu an çok istek var. Birkaç dakika sonra tekrar deneyin." });
    } else if (error instanceof Anthropic.APIError) {
      console.error("Claude API hatası", error.status, error.message);
      return res.status(502).json({ error: `Claude API hatası (${error.status ?? "bağlantı"}). Biraz sonra tekrar deneyin.` });
    }
    console.error(error);
    return res.status(500).json({ error: "Beklenmeyen bir hata oldu." });
  }
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
