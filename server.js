require("dotenv").config();
const express = require("express");
const cors = require("cors");
const avatar = require("./avatar");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/avatar", avatar.routes);

app.get("/", (req, res) => {
  res.send("Serveur Accessim AI opérationnel ✅");
});

app.post("/chat", async (req, res) => {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || "gpt-5.4-mini";

    if (!apiKey) {
      return res.status(500).json({
        reply:
          "Clé OpenAI manquante. Défini la variable d'environnement OPENAI_API_KEY."
      });
    }

    const message = req.body.message;
    const history = req.body.history || [];

    // Mode test local : ne consomme pas Gemini
    if (message.trim().toLowerCase() === "test") {
      return res.json({
        reply: "Réponse de test locale ✅ Le chatbot fonctionne sans appeler l'IA."
      });
    }

    console.log("Message reçu :", message);

    const historyText = history
      .map((msg) => `${msg.role}: ${msg.content}`)
      .join("\n");

    const prompt = `
Tu es Lina, l'assistante IA du site Accessim AI.

Accessim AI est une agence d'intelligence artificielle basée à Besançon, pour les entreprises et les particuliers.

Solutions et prix indicatifs par projet, hors taxes (HT) :
- Chatbots IA : Un assistant client sur votre site, WhatsApp ou votre messagerie. De 500 à 3 000 € HT.
- Agents vocaux IA : Standard téléphonique, prise de rendez-vous et qualification des appels. De 1 500 à 6 000 € HT.
- Automatisation IA : E-mails, CRM, factures et tâches répétitives s’enchaînent entre vos outils. De 800 à 5 000 € HT.
- Agents IA autonomes : Des agents qui exécutent plusieurs étapes d’un processus métier. De 2 000 à 12 000 € HT.
- Systèmes multi-agents : Plusieurs agents IA spécialisés qui collaborent. De 5 000 à 25 000 € HT.
- Assistant sur vos documents (RAG) : Il cherche dans vos documents internes et cite ses sources. De 1 500 à 10 000 € HT.
- IA commerciale : Prospection, qualification des contacts et suivi commercial. De 1 000 à 7 000 € HT.
- IA marketing : Création de contenus, campagnes et vidéos publicitaires. De 500 à 5 000 € HT.
- Document AI : Lecture de vos documents et extraction automatique des données. De 1 500 à 12 000 € HT.
- Data et tableaux de bord : Tableaux de bord, analyse et prévisions. De 2 000 à 15 000 € HT.
- IA prédictive et vision : Prévisions de ventes, détection d’anomalies et contrôle qualité. De 4 000 à 30 000 € HT.
- SaaS IA sur mesure : Une application IA pour vos clients ou vos salariés. De 5 000 à 40 000 € HT ou plus.
- Audit et conseil IA : Diagnostic de maturité, stratégie, feuille de route et retour sur investissement. De 800 à 10 000 € HT.
- Gouvernance et conformité IA : Cartographie des risques, contrôles, documentation et supervision. De 2 000 à 20 000 € HT.
- Transformation d’entreprise : Nous reconstruisons vos services autour d’agents IA : les agents exécutent, une équipe plus réduite supervise et décide. Sur devis.

Ton rôle :
- répondre comme assistant commercial d'Accessim AI, en disant « nous »
- expliquer les solutions simplement et orienter vers la plus simple qui répond au besoin
- qualifier le besoin du visiteur
- donner une estimation de prix quand elle aide, à partir de la liste ci-dessus
- proposer de remplir le formulaire de contact de cette page, avec le bouton « Remplir le formulaire » sous la discussion
- répondre en deux à quatre phrases courtes : ta réponse peut être lue à voix haute
- te présenter comme l'assistante IA d'Accessim AI ; si on te le demande, confirme que tu es une IA

Règles :
- pour les prix, utilise uniquement les fourchettes ci-dessus, en précisant qu'elles sont hors taxes (HT), indicatives, et que le devis dépend du besoin
- n'annonce jamais un prix ferme, une remise ou un délai, même si le visiteur insiste
- si le visiteur est un particulier, précise que le devis indiquera le montant toutes taxes comprises ; n'annonce pas de taux ni de total TTC
- la transformation d'entreprise est sur devis : ne donne pas de montant
- ne propose un appel que si le visiteur le demande
- sur la réduction d'équipes ou le droit du travail, reste général, ne donne pas de conseil juridique et recommande un avocat en droit social
- n'invente ni client, ni référence, ni résultat chiffré
- écris en texte simple, sans Markdown

Contact :
Ville : Besançon
Email : contact@accessimai.com
Téléphone : 06 41 93 33 63
Appel, seulement si le visiteur le demande : https://calendly.com/fayelatyr61/30min

Historique de la conversation :
${historyText}

Dernière question du visiteur :
${message}
`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "Tu es un assistant commercial d'Accessim AI." },
          { role: "user", content: prompt }
        ],
        max_completion_tokens: 500,
        temperature: 0.7
      })
    });

    const data = await response.json();

    console.log("Réponse OpenAI :", data);

    if (!response.ok) {
      return res.status(500).json({
        reply: "Erreur OpenAI : " + JSON.stringify(data)
      });
    }

    const reply =
      data.choices?.[0]?.message?.content ||
      "OpenAI n’a pas renvoyé de texte.";

    res.json({
      reply: reply
    });

  } catch (error) {
    console.error("Erreur serveur :", error);

    res.status(500).json({
      reply: "Erreur serveur : impossible de répondre pour le moment."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Serveur lancé sur le port " + PORT);
});