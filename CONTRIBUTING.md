# Contributing

Grazie per l'interesse. Dalla versione 1.12.0 Mech Simulator è un software proprietario (vedi [LICENSE](LICENSE)) e **non accetta più contributi esterni**, a meno che il titolare non li concordi per iscritto prima. Se vuoi proporre una modifica, scrivi prima aprendo una segnalazione: senza un accordo scritto una pull request non verrà esaminata né integrata. Grazie della comprensione.

Il resto di questo file è per chi lavora sul progetto con il permesso del titolare.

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

Il codice è proprietario e protetto da diritti d'autore (vedi [LICENSE](LICENSE)). Un contributo concordato per iscritto viene integrato solo con un accordo che ne regola la cessione o la licenza al titolare. Le versioni fino alla 1.11.0 inclusa restano sotto licenza MIT ([LICENSE-MIT-fino-alla-1.11.0.txt](LICENSE-MIT-fino-alla-1.11.0.txt)).
