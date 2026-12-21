/*
 * Applica le impostazioni di config.js alle pagine. Senza JavaScript i pulsanti restano
 * spenti (nessun collegamento sbagliato) e il testo dice «in arrivo».
 */
;(function () {
  'use strict'

  function testo(valore) {
    return typeof valore === 'string' ? valore.trim() : ''
  }

  function indirizzoWeb(valore) {
    var v = testo(valore)
    return /^https:\/\/[^\s]+$/i.test(v) ? v : ''
  }

  function indirizzoPosta(valore) {
    var v = testo(valore)
    return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? v : ''
  }

  function accendi(pulsante, indirizzo) {
    pulsante.setAttribute('href', indirizzo)
    pulsante.removeAttribute('aria-disabled')
    var etichetta = pulsante.getAttribute('data-testo')
    if (etichetta) pulsante.textContent = etichetta
  }

  var acquisto = indirizzoWeb(typeof LINK_ACQUISTO === 'undefined' ? '' : LINK_ACQUISTO)
  var download = indirizzoWeb(typeof LINK_DOWNLOAD === 'undefined' ? '' : LINK_DOWNLOAD)
  var posta = indirizzoPosta(typeof EMAIL_ASSISTENZA === 'undefined' ? '' : EMAIL_ASSISTENZA)
  var prezzo = testo(typeof PREZZO === 'undefined' ? '' : PREZZO)

  Array.prototype.forEach.call(document.querySelectorAll('[data-acquista]'), function (el) {
    if (acquisto) accendi(el, acquisto)
  })
  Array.prototype.forEach.call(document.querySelectorAll('[data-scarica]'), function (el) {
    if (download) accendi(el, download)
  })
  Array.prototype.forEach.call(document.querySelectorAll('[data-email]'), function (el) {
    if (!posta) return
    el.textContent = posta
    if (el.tagName === 'A') el.setAttribute('href', 'mailto:' + posta)
  })
  Array.prototype.forEach.call(document.querySelectorAll('[data-prezzo]'), function (el) {
    if (prezzo) el.textContent = prezzo
  })
})()
