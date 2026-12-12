// Micro partagé. Règles (catalogue §8) :
// - permission demandée AU CLIC, par atelier, jamais au chargement ;
// - traitement 100 % local : aucun octet n'est envoyé, rien n'est enregistré sans bouton explicite ;
// - echoCancellation / noiseSuppression / autoGainControl DÉSACTIVÉS (sinon les mesures
//   de hauteur, de réverbération et de formants sont faussées).
import { audioCtx } from "./audio";

export type MicHandle = {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  stop: () => void;
};

export type MicError = "unsupported" | "denied" | "notfound" | "other";

export const MIC_PRIVACY =
  "Le son du micro est analysé dans votre navigateur, sur votre appareil. Rien n'est envoyé ni enregistré.";

export async function openMic(): Promise<MicHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { kind: "unsupported" as MicError });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      video: false,
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    const kind: MicError = name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "notfound" : "other";
    throw Object.assign(new Error(kind), { kind });
  }
  const c = audioCtx();
  const source = c.createMediaStreamSource(stream);
  let stopped = false;
  return {
    stream, source,
    stop() {
      if (stopped) return; stopped = true;
      try { source.disconnect(); } catch { /* */ }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

export function micErrorText(kind: MicError | string | undefined): string {
  switch (kind) {
    case "unsupported": return "Ce navigateur ne donne pas accès au micro (il faut une page en https ou en localhost).";
    case "denied": return "Accès au micro refusé. L'atelier fonctionne aussi avec le générateur intégré.";
    case "notfound": return "Aucun micro détecté. L'atelier fonctionne aussi avec le générateur intégré.";
    default: return "Le micro n'a pas pu être ouvert. L'atelier fonctionne aussi avec le générateur intégré.";
  }
}
