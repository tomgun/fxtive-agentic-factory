#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)' 2>/dev/null; then
 echo "Fxtive tarvitsee Node.js 24:n tai uudemman. Asenna Node.js ja avaa uudelleen."
 read -r -p "Sulje painamalla Enter." dummy
 exit 1
fi
shasum -a 256 -c SHA256SUMS
echo "Fxtive Agentic Factory"
echo "1  Kokeile paikallista esimerkkiprojektia"
echo "2  Valitse oma projekti"
echo "3  Avaa Fxtiven tyylilaboratorio"
read -r -p "Valinta [1] " valinta
mkdir -p "$HOME/Fxtive"
case "$valinta" in
  2) project=$(osascript -e 'POSIX path of (choose folder with prompt "Valitse tuotantoprojekti")') ;;
  3) project="$HOME/Fxtive/Lab"; if [ ! -e "$project" ]; then ./fxtive ui-lab "$project"; fi ;;
  1|"") project="$HOME/Fxtive/Pulse"; if [ ! -e "$project" ]; then ./fxtive quality-demo "$project"; fi ;;
  *) exit 1 ;;
esac
args=(serve --open)
read -r -p "Salli Claude Code -kutsut erillisellä vahvistuksella? [k/E] " answer
if [ "$answer" = k ];then args+=(--claude);fi
read -r -p "Salli Codex CLI -kutsut erillisellä vahvistuksella? [k/E] " answer
if [ "$answer" = k ];then args+=(--codex);fi
read -r -p "Salli tarkastettujen muutosten kirjoitus erillisellä vahvistuksella? [k/E] " answer
if [ "$answer" = k ];then args+=(--edit);fi
if [ -f "$project/fxtive.tests.json" ];then
 read -r -p "Salli tarkistamasi projektin Node-testit ja ehdotetun koodin suoritus tällä koneella? [k/E] " answer
 if [ "$answer" = k ];then args+=(--node-tests);fi
fi
exec ./fxtive "${args[@]}" "$project"
