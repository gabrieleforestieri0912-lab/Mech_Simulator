/*
 * Mech Simulator: impostazioni del sito.
 * Sono le uniche quattro cose da compilare nel codice; i dati del venditore nelle
 * pagine legali si cercano con «DA COMPILARE» (vedi LEGGIMI.md).
 *
 * Finché un valore è vuoto il pulsante o il testo corrispondente resta spento o mostra «in arrivo».
 */

/* Link di pagamento Stripe (Payment Link), per esempio "https://buy.stripe.com/...".
   Deve cominciare con https://. Vuoto = «Acquista» disabilitato. */
const LINK_ACQUISTO = ''

/* Dove si scarica il simulatore: di solito la pagina delle Release del repository pubblico,
   per esempio "https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest".
   Vuoto = «Prova gratis» disabilitato. */
const LINK_DOWNLOAD = ''

/* Indirizzo di posta per assistenza, rimborsi e privacy, per esempio "assistenza@example.com". Vuoto = «in arrivo». */
const EMAIL_ASSISTENZA = ''

/* Prezzo IVA inclusa, come testo, per esempio "39 €". Vuoto = «prezzo in arrivo». */
const PREZZO = ''
