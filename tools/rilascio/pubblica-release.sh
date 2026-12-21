#!/usr/bin/env bash
# Crea (o completa) la Release di una versione su un repository GitHub, con i pacchetti già costruiti.
#
#   bash tools/rilascio/pubblica-release.sh <proprietario/repository> <etichetta> [cartella]
#
# Esempio:  GH_TOKEN=... bash tools/rilascio/pubblica-release.sh gabrieleforestieri0912-lab/mech-simulator-releases v1.12.0 release
#
# Nella cartella (predefinita: release) servono i pacchetti, latest.yml, latest-linux.yml, il blockmap, SHA256SUMS.txt e note.md:
# li prepara il flusso .github/workflows/release.yml. Il token (GH_TOKEN) deve poter scrivere i «Contents» del repository di
# destinazione. Se la Release esiste già (un secondo tentativo dopo un errore) i file vengono sostituiti invece di fallire.
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "uso: $0 <proprietario/repository> <etichetta> [cartella]" >&2
  exit 2
fi
repo="$1"
etichetta="$2"
cartella="${3:-release}"

if [ -z "${GH_TOKEN:-}" ]; then
  echo "GH_TOKEN è vuoto: serve un token con permesso di scrittura su $repo." >&2
  exit 1
fi

cd "$cartella"
file=(
  Mech-Simulator-Setup.exe Mech-Simulator-Portable.exe
  Mech-Simulator-mac-arm64.dmg Mech-Simulator-mac-x64.dmg
  Mech-Simulator.AppImage
  SHA256SUMS.txt latest.yml Mech-Simulator-Setup.exe.blockmap latest-linux.yml
)
for f in "${file[@]}" note.md; do
  if [ ! -f "$f" ]; then
    echo "manca $cartella/$f: non pubblico una Release incompleta." >&2
    exit 1
  fi
done

# latest.yml e latest-linux.yml sono ciò che il simulatore installato legge per sapere che c'è una versione nuova.
if gh release view "$etichetta" --repo "$repo" >/dev/null 2>&1; then
  echo "La Release $etichetta esiste già su $repo: sostituisco i file."
  gh release upload "$etichetta" "${file[@]}" --repo "$repo" --clobber
else
  gh release create "$etichetta" "${file[@]}" \
    --repo "$repo" --title "Mech Simulator ${etichetta#v}" --notes-file note.md
fi
echo "Pubblicato $etichetta su https://github.com/$repo/releases/tag/$etichetta"
