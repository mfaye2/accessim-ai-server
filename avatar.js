// Avatar vidéo réaliste : Simli fournit l'image, OpenAI fournit la voix.
// Clés à mettre dans .env sur votre PC, ou dans les variables du serveur en ligne :
// OPENAI_API_KEY et SIMLI_API_KEY (obligatoires), SIMLI_FACE_ID (facultatif, pour changer de visage).
// Sans clé, ou quand le quota est épuisé, le site garde automatiquement l'avatar dessiné.
const express = require("express");
const { randomUUID } = require("crypto");

const VISAGE = "8b1a04c8-b548-452f-bf7f-04907ea9720f"; // « Lina », visage du catalogue Simli
const DUREE_MAX = 180; // secondes de vidéo par conversation
const INACTIVITE_MAX = 60; // secondes de silence avant l'arrêt de la vidéo
const APPELS_PAR_JOUR = 40; // tous visiteurs confondus
const APPELS_PAR_VISITEUR = 4; // par heure
const LETTRES_PAR_APPEL = 3000; // texte lu à voix haute par conversation
const LETTRES_PAR_PHRASE = 500;

const HEURE = 3600 * 1000;
const billets = new Map(); // un billet par conversation : seul un appel en cours peut utiliser la voix
let appels = [];

const pret = () => Boolean(process.env.SIMLI_API_KEY && process.env.OPENAI_API_KEY);
const visiteur = (req) => (req.get("x-forwarded-for") || req.ip || "").split(",")[0].trim();

// OpenAI envoie du son à 24 000 Hz, Simli attend du 16 000 Hz : on filtre puis on garde 2 points sur 3.
const DEMI = 24;
const FILTRES = [0, 0.5].map((decalage) => {
  const f = [];
  for (let k = -DEMI + 1; k <= DEMI; k++) {
    const x = k - decalage;
    const s = (x * 2) / 3;
    f.push((s === 0 ? 1 : Math.sin(Math.PI * s) / (Math.PI * s)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / DEMI)));
  }
  const somme = f.reduce((a, b) => a + b, 0);
  return f.map((v) => v / somme);
});
function vers16k(source) {
  const n = Math.floor(source.length / 2);
  const total = Math.floor((n * 2) / 3);
  const sortie = Buffer.alloc(total * 2);
  for (let i = 0; i < total; i++) {
    const base = Math.floor(i * 1.5);
    const filtre = FILTRES[i % 2];
    let v = 0;
    for (let k = 0; k < filtre.length; k++) {
      const j = base + k - DEMI + 1;
      if (j >= 0 && j < n) v += source.readInt16LE(j * 2) * filtre[k];
    }
    sortie.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), i * 2);
  }
  return sortie;
}

const routes = express.Router();

routes.get("/etat", (req, res) => res.json({ video: pret() }));

// Ouvre une conversation vidéo : la clé Simli reste ici, le navigateur reçoit un jeton temporaire.
routes.post("/session", async (req, res) => {
  if (!pret()) return res.status(503).json({ erreur: "Vidéo non configurée" });
  const maintenant = Date.now();
  const qui = visiteur(req);
  appels = appels.filter((a) => maintenant - a.quand < 24 * HEURE);
  for (const [cle, b] of billets) if (b.fin < maintenant) billets.delete(cle);
  if (appels.length >= APPELS_PAR_JOUR || appels.filter((a) => a.qui === qui && maintenant - a.quand < HEURE).length >= APPELS_PAR_VISITEUR) {
    return res.status(429).json({ erreur: "Limite de conversations vidéo atteinte" });
  }
  const appel = { qui, quand: maintenant };
  appels.push(appel);
  try {
    const reponse = await fetch("https://api.simli.ai/compose/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-simli-api-key": process.env.SIMLI_API_KEY },
      body: JSON.stringify({
        faceId: process.env.SIMLI_FACE_ID || VISAGE,
        handleSilence: true,
        maxSessionLength: DUREE_MAX,
        maxIdleTime: INACTIVITE_MAX,
        // Hauteur de 768 : le portrait entier tient dans l'image. Plus petit, Simli couperait la tête.
        streaming_width: 1366,
        streaming_height: 768
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!reponse.ok) throw new Error(`Simli ${reponse.status} : ${(await reponse.text()).slice(0, 300)}`);
    const { session_token } = await reponse.json();
    if (!session_token) throw new Error("Simli n'a pas renvoyé de jeton");
    const billet = randomUUID();
    billets.set(billet, { fin: maintenant + (DUREE_MAX + 60) * 1000, reste: LETTRES_PAR_APPEL });
    res.json({ jeton: session_token, billet });
  } catch (erreur) {
    appels = appels.filter((a) => a !== appel);
    console.error("Avatar vidéo indisponible :", erreur.message);
    res.status(502).json({ erreur: "Vidéo indisponible" });
  }
});

// Transforme une phrase en son, au format attendu par Simli.
routes.post("/voix", async (req, res) => {
  const { billet, texte } = req.body || {};
  const b = billets.get(billet);
  if (!b || b.fin < Date.now()) return res.status(403).json({ erreur: "Conversation terminée" });
  if (typeof texte !== "string" || !texte.trim() || texte.length > LETTRES_PAR_PHRASE) return res.status(400).json({ erreur: "Texte invalide" });
  if (b.reste < texte.length) return res.status(429).json({ erreur: "Limite de voix atteinte" });
  b.reste -= texte.length;
  try {
    const reponse = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "marin",
        input: texte,
        instructions: "Parle en français de France, avec une voix chaleureuse, claire et professionnelle, à un rythme naturel.",
        response_format: "pcm"
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!reponse.ok) throw new Error(`OpenAI ${reponse.status} : ${(await reponse.text()).slice(0, 300)}`);
    res.type("application/octet-stream").send(vers16k(Buffer.from(await reponse.arrayBuffer())));
  } catch (erreur) {
    console.error("Voix indisponible :", erreur.message);
    res.status(502).json({ erreur: "Voix indisponible" });
  }
});

module.exports = { routes, vers16k };
