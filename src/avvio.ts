import './index.css'

/*
 * Prima la foto della pagina, poi il programma: caricarlo occupa la finestra per
 * qualche secondo, e senza questa attesa resterebbe vuota fino alla fine.
 */
const fotogramma = () => new Promise((resolve) => requestAnimationFrame(resolve))
const attesa = new Promise((resolve) => setTimeout(resolve, 800))
const disegnata = (async () => {
  await document.querySelector<HTMLImageElement>('#root img')?.decode().catch(() => undefined)
  await fotogramma()
  await fotogramma()
})()

void Promise.race([disegnata, attesa]).then(() => import('./main'))
