/* Memoria del browser finta: va importata prima degli store, che la leggono al caricamento. */
const saved = new Map<string, string>()
const localStorage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
  removeItem: (key: string) => void saved.delete(key)
}
Object.assign(globalThis, { localStorage, window: { localStorage }, document: { pointerLockElement: null } })
