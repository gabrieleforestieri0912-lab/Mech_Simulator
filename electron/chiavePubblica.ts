/**
 * Chiave pubblica con cui il programma verifica le chiavi di licenza.
 * Segnaposto vuoto: con una chiave vuota nessuna chiave di licenza risulta valida.
 * Prima della prima uscita il proprietario genera la coppia di chiavi con
 * `node tools/licenze/emetti.mjs --genera`, che riscrive questo file; poi lo registra nel repository.
 * La chiave privata (`.licenze-segrete/privata.pem`) resta fuori dal repository e va custodita.
 */
export const CHIAVE_PUBBLICA_PEM = ''
