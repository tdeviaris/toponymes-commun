// commun/api/contact.js - fonction Vercel du formulaire de contact, commune aux deux
// sites : chaque site la reexporte depuis son api/contact.js.
// Reçoit les données du formulaire de contact, envoie un email via Resend
// et enregistre la soumission dans la Google Sheet via Apps Script Web App.
//
// Variables d'environnement requises (Vercel Dashboard > Settings > Environment Variables) :
//   RESEND_API_KEY         — clé API Resend (https://resend.com)
//   CONTACT_FROM_EMAIL     — adresse expéditrice vérifiée sur Resend (ex: contact@frenchnamesaustralia.com)
//   CONTACT_TO_EMAIL       — destinataire
//   GOOGLE_SHEET_WEBHOOK   — URL du Google Apps Script Web App déployé sur la feuille

import { adresseClient, creeLimiteur, origineAutorisee } from './garde.js';

const limiteVisiteur = creeLimiteur({ fenetreMs: 15 * 60 * 1000, max: 5 });

const TYPES_DE_DEMANDE = new Map([
  ['contact', 'Prise de contact'],
  ['improvement', "Demande d'amélioration"],
  ['correction', 'Demande de correction'],
]);

// Les memes longueurs que les champs de contact.html.
const LONGUEURS = { name: 200, email: 254, subject: 200, message: 5000 };
const ADRESSE_EMAIL = /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\]+$/;

const echappeHtml = (texte) => texte
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// Google Sheets execute une cellule qui commence par l'un de ces signes ;
// l'apostrophe de tete la fait lire comme du texte. doPost, dans
// Toponyms_update.gs, prend la meme precaution.
const neutraliseFormule = (texte) => (/^\s*[=+\-@]/.test(texte) ? `'${texte}` : texte);

// Le site d'ou vient le message, pour l'objet et l'en-tete du courriel.
function nomDuSite(req) {
  const origine = origineAutorisee(req) || '';
  return origine.includes('flinders') ? 'Flinders Place Names' : 'French Place Names';
}

export default async function handler(req, res) {
  const allowedOrigin = origineAutorisee(req);

  // CORS
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    if (!allowedOrigin) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!allowedOrigin) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }

  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
    return res.status(403).json({ error: 'Cross-site requests are not allowed' });
  }

  if (!limiteVisiteur(adresseClient(req))) {
    return res.status(429).json({
      error: 'Trop de demandes envoyées. Merci de réessayer plus tard.',
    });
  }

  const { type, website, human } = req.body || {};

  // Anti-spam : honeypot (un bot aura rempli ce champ)
  if (website) {
    return res.status(200).json({ success: true }); // faux succès pour ne pas alerter le bot
  }

  // Validation
  const champs = {};
  for (const [nom, longueur] of Object.entries(LONGUEURS)) {
    const valeur = req.body?.[nom] ?? '';
    if (typeof valeur !== 'string' || valeur.length > longueur) {
      return res.status(400).json({ error: `Champ ${nom} invalide ou trop long.` });
    }
    champs[nom] = valeur.trim();
  }
  const { name, email, message } = champs;
  const subject = champs.subject.replace(/\s+/g, ' '); // un objet tient sur une ligne

  if (!type || !email) {
    return res.status(400).json({ error: 'Les champs type et email sont obligatoires.' });
  }
  const typeLabel = TYPES_DE_DEMANDE.get(type);
  if (!typeLabel) {
    return res.status(400).json({ error: 'Type de demande inconnu.' });
  }
  if (!ADRESSE_EMAIL.test(email)) {
    return res.status(400).json({ error: 'Adresse email invalide.' });
  }
  if (human !== true) {
    return res.status(400).json({ error: 'Confirmation humaine manquante.' });
  }

  const timestamp = new Date().toISOString();

  const errors = [];

  // ─── 1. Envoi email via Resend ────────────────────────────────────────────
  const resendKey  = process.env.RESEND_API_KEY;
  const fromEmail  = process.env.CONTACT_FROM_EMAIL;
  const toEmail    = process.env.CONTACT_TO_EMAIL;

  if (!resendKey || !fromEmail || !toEmail) {
    errors.push('Email : RESEND_API_KEY, CONTACT_FROM_EMAIL ou CONTACT_TO_EMAIL non configurés.');
  } else {
    const emailSubject = subject
      ? `[${nomDuSite(req)}] ${subject}`
      : `[${nomDuSite(req)}] ${typeLabel}`;

    const htmlBody = `
      <table style="font-family:Arial,sans-serif;font-size:14px;color:#333;border-collapse:collapse;width:100%;max-width:600px">
        <tr><td colspan="2" style="background:#0056b3;color:#fff;padding:14px 18px;font-size:16px;font-weight:bold">
          Nouveau message — ${nomDuSite(req)}
        </td></tr>
        <tr><td style="padding:10px 18px;font-weight:bold;width:160px">Date</td><td style="padding:10px 18px">${timestamp}</td></tr>
        <tr style="background:#f4f8ff"><td style="padding:10px 18px;font-weight:bold">Type</td><td style="padding:10px 18px">${typeLabel}</td></tr>
        <tr><td style="padding:10px 18px;font-weight:bold">Nom</td><td style="padding:10px 18px">${echappeHtml(name) || '—'}</td></tr>
        <tr style="background:#f4f8ff"><td style="padding:10px 18px;font-weight:bold">Email</td><td style="padding:10px 18px"><a href="mailto:${echappeHtml(email)}">${echappeHtml(email)}</a></td></tr>
        <tr><td style="padding:10px 18px;font-weight:bold">Objet</td><td style="padding:10px 18px">${echappeHtml(subject) || '—'}</td></tr>
        <tr style="background:#f4f8ff;vertical-align:top"><td style="padding:10px 18px;font-weight:bold">Message</td>
          <td style="padding:10px 18px">${echappeHtml(message).replace(/\n+/g, ' ') || '—'}</td></tr>
      </table>`;

    try {
      console.log('[contact] Tentative envoi Resend →', { from: fromEmail, to: toEmail, subject: emailSubject });
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          reply_to: email,
          subject: emailSubject,
          html: htmlBody,
        }),
      });
      const resendBody = await emailRes.text();
      if (!emailRes.ok) {
        console.error('[contact] Resend erreur :', emailRes.status, resendBody);
        errors.push(`Email Resend : ${emailRes.status} — ${resendBody}`);
      } else {
        console.log('[contact] Resend succès :', emailRes.status, resendBody);
      }
    } catch (err) {
      console.error('[contact] Resend exception :', err.message);
      errors.push(`Email Resend (réseau) : ${err.message}`);
    }
  }

  // ─── 2. Enregistrement Google Sheet via Apps Script Web App ───────────────
  const sheetWebhook = process.env.GOOGLE_SHEET_WEBHOOK;

  if (!sheetWebhook) {
    errors.push('Google Sheet : GOOGLE_SHEET_WEBHOOK non configuré.');
  } else {
    try {
      const sheetRes = await fetch(sheetWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timestamp,
          type: typeLabel,
          name: neutraliseFormule(name),
          email: neutraliseFormule(email),
          subject: neutraliseFormule(subject),
          message: neutraliseFormule(message),
        }),
      });
      if (!sheetRes.ok) {
        const detail = await sheetRes.text();
        errors.push(`Google Sheet : ${sheetRes.status} — ${detail}`);
      }
    } catch (err) {
      errors.push(`Google Sheet (réseau) : ${err.message}`);
    }
  }

  // ─── Réponse ──────────────────────────────────────────────────────────────
  if (errors.length > 0) {
    console.error('[contact] Erreurs partielles :', errors);
    // On renvoie quand même 200 si au moins l'email OU la sheet a réussi
    const totalActions = (resendKey && fromEmail ? 1 : 0) + (sheetWebhook ? 1 : 0);
    if (errors.length >= totalActions) {
      return res.status(500).json({ error: 'Échec de l\'envoi.' });
    }
  }

  return res.status(200).json({ success: true });
}
