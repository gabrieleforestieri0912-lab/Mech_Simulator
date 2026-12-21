# Contributing

Grazie per l'interesse. Il progetto è un simulatore desktop dimostrativo, non un servizio in produzione: le PR piccole e verificabili sono le benvenute.

## Prima di iniziare

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

Leggi almeno:

- [docs/architettura.md](docs/architettura.md) — dove vive cosa;
- [docs/sviluppo.md](docs/sviluppo.md) — convenzioni, debug, checklist;
- [docs/fisica.md](docs/fisica.md) — se tocchi Rapier o le formule di stabilità.

## Regole pratiche

- **TypeScript strict**: niente `any` per aggirare i tipi.
- **Commenti in italiano**, identificatori in inglese. Spiega il *perché*.
- **Una modifica, un tema**: non mescolare refactor e feature.
- **Nessun asset binario** senza discussione: texture e modelli sono procedurali.
- **Nessuna nuova dipendenza** senza motivazione (Three + Rapier sono già pesanti).
- **Non cambiare i numeri della fisica** senza una misura o una prova visiva.
- **Rispetta i pattern esistenti**: Zustand per lo stato, bus per gli FX, funzioni pure per la diagnostica.

## Checklist PR

- [ ] `npm run typecheck` verde
- [ ] `npm run build` verde
- [ ] smoke test: boot, cambio baia, equip, test, fuoco, stop
- [ ] nessuna eccezione in console
- [ ] 60 fps mantenuti in panoramica, in baia e durante il fuoco (finestra visibile)
- [ ] documentazione aggiornata se cambia un comportamento o un numero

## Aree aperte

Vedi [docs/sviluppo.md#10-roadmap-tecnica](docs/sviluppo.md#roadmap-tecnica): test automatici, danno da mischia, audio, packaging, localizzazione, accessibilità.

## Licenza

Contribuendo accetti che il codice sia rilasciato sotto licenza MIT (vedi [LICENSE](LICENSE)).
