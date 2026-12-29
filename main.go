// fxtive runs a bounded private-repository workflow on a developer's Mac.
package main

import (
	"bufio"
	"local/fxtive/internal/buildinfo"
	"local/fxtive/internal/guard"
	"local/fxtive/internal/process"
	"local/fxtive/internal/strictjson"

	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"syscall"
	"time"
)

const version = buildinfo.Version

//go:embed all:starter all:engine all:example-existing control/*.py control/*.json control/*.cjs control/*.txt examples/*.json release/GO-LICENSE.txt
var assets embed.FS

type Files map[string]string
type obj map[string]any

func stop(s string, args ...any)          { guard.Stop(s, args...) }
func must(e error)                        { guard.Must(e) }
func need(ok bool, s string, args ...any) { guard.Need(ok, s, args...) }
func guarded(f func()) error              { return guard.Guarded(f) }
func uniqueJSON(s string)                 { strictjson.Validate(s) }
func asset(name string) string            { b, e := assets.ReadFile(name); must(e); return string(b) }
func encode(v any) string                 { b, e := json.Marshal(v); must(e); return string(b) }
func decode[T any](s string) T            { var v T; must(json.Unmarshal([]byte(s), &v)); return v }
func hash(s string) string                { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:]) }
func nonce() string                       { var b [8]byte; _, e := rand.Read(b[:]); must(e); return hex.EncodeToString(b[:]) }
func path(parts ...string) string         { return filepath.Join(parts...) }
func home() string                        { h, e := os.UserHomeDir(); must(e); return h }
func state() string {
	root := path(home(), ".eng", "v030")
	if name := os.Getenv("ENG_PROJECT"); name != "" {
		need(match("^[a-z0-9][a-z0-9-]{0,30}$", name), "Virheellinen ENG_PROJECT")
		return path(root, "projects", name)
	}
	return root
}
func mkdir(p string)      { must(os.MkdirAll(p, 0700)) }
func get(p string) string { b, e := os.ReadFile(p); must(e); return string(b) }
func exists(p string) bool {
	_, e := os.Lstat(p)
	if os.IsNotExist(e) {
		return false
	}
	must(e)
	return true
}
func put(p, data string) {
	mkdir(filepath.Dir(p))
	f, e := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	must(e)
	_, e = f.WriteString(data)
	ce := f.Close()
	must(e)
	must(ce)
}
func replace(p, data string)       { tmp := p + "." + nonce(); put(tmp, data); must(os.Rename(tmp, p)) }
func match(pattern, s string) bool { return regexp.MustCompile(pattern).MatchString(s) }
func cleanEnv(keys ...string) []string {
	env := []string{"LC_ALL=C", "NO_COLOR=1", "GH_PROMPT_DISABLED=1", "GH_NO_UPDATE_NOTIFIER=1"}
	for _, k := range append([]string{"PATH", "HOME", "TMPDIR", "USER", "LOGNAME", "TERM"}, keys...) {
		if v := os.Getenv(k); v != "" {
			env = append(env, k+"="+v)
		}
	}
	return env
}

func run(dir string, env []string, input string, timeout time.Duration, name string, args ...string) string {
	return process.Run(name == "isolagent", dir, env, input, timeout, name, args...)
}
func tree(base string) Files {
	files := Files{}
	must(fs.WalkDir(assets, base, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			files[strings.TrimPrefix(p, base+"/")] = asset(p)
		}
		return nil
	}))
	return files
}
func scaffold(dir string) {
	files := tree("starter")
	for k, v := range tree("engine/files") {
		files[k] = v
	}
	files[".engineering/consistency.json"] = asset("examples/rooms.consistency.json")
	must(os.Mkdir(dir, 0700))
	for k, v := range files {
		put(path(dir, k), v)
	}
	fmt.Println("Luotu", dir, "· 4 vaatimusta, 6 esimerkkiä. GitHubiin ei kirjoitettu.")
}
func install() {
	exe, e := os.Executable()
	must(e)
	dest := path(home(), ".local", "bin", "fxtive")
	if exists(dest) {
		need(hash(get(exe)) == hash(get(dest)), "Kohde on jo olemassa, en korvaa: %s", dest)
	} else {
		put(dest, get(exe))
		must(os.Chmod(dest, 0700))
	}
	fmt.Println("Asennettu:", dest, "\nJos hakemisto ei ole PATHissa, käytä ~/.local/bin/fxtive")
}

var reader = bufio.NewReader(os.Stdin)

func ask(q, def string) string {
	fmt.Printf("%s [%s] ", q, def)
	v, e := reader.ReadString('\n')
	must(e)
	v = strings.TrimSpace(v)
	if v == "" {
		return def
	}
	return v
}

// What is installed and signed in, what is missing and what the missing thing prevents.
// look finds a program, ask runs a status command of it. No model is called and nothing is changed.
func doctorLines(look func(string) (string, bool), ask func(string, ...string) (string, bool), config bool) []string {
	rows := []string{}
	row := func(name, ok, missing string) bool {
		p, found := look(name)
		if found {
			rows = append(rows, "  OK       "+name+" · "+ok+" · "+p)
		} else {
			rows = append(rows, "  PUUTTUU  "+name+" · "+missing)
		}
		return found
	}
	rows = append(rows, "Välttämätön")
	node := row("node", "keskustelu, selain ja Node-testit", "ilman Node.js 24:ää fxtive serve ja fxtive chat eivät käynnisty: https://nodejs.org/")
	rows = append(rows, "Mallit · vähintään yksi, muuten vastaukset siirretään käsin")
	models := 0
	if row("claude", "Claude Code", "Claude-malleja ei voi kutsua: asenna Claude Code ja aja claude auth login") {
		out, ok := ask("claude", "auth", "status")
		if ok && strings.Contains(strings.Join(strings.Fields(out), ""), "\"loggedIn\":true") {
			rows = append(rows, "           kirjautunut")
			models++
		} else {
			rows = append(rows, "           EI KIRJAUTUNUT · aja claude auth login")
		}
	}
	if row("codex", "Codex CLI", "Codex-malleja ei voi kutsua: asenna Codex CLI ja aja codex login") {
		out, ok := ask("codex", "login", "status")
		switch {
		case ok && strings.Contains(out, "ChatGPT"):
			rows = append(rows, "           kirjautunut ChatGPT-tilauksella")
			models++
		case ok && strings.Contains(out, "API key"):
			rows = append(rows, "           KIRJAUTUNUT API-AVAIMELLA · Fxtive käyttää vain tilausta: aja codex login")
		default:
			rows = append(rows, "           EI KIRJAUTUNUT · aja codex login")
		}
	}
	rows = append(rows, "Eristys · vahva suositus")
	vm := row("isolagent", "agenttityö virtuaalikoneessa", "agentti ei voi toteuttaa tehtäviä itsenäisesti; keskustelu ja ehdotukset toimivat")
	row("docker", "testien ajo säiliössä", "Fxtiven oma integraatiotesti ja säiliössä ajettavat tarkistukset jäävät pois")
	rows = append(rows, "Projektien testit ja muu · tarpeen mukaan")
	row("python3", "Python-projektien testit", "Python-testejä ei voi ajaa")
	row("go", "Fxtiven oma kehitys", "tarvitaan vain Fxtiven itsensä rakentamiseen")
	row("git", "työpuut ja historia", "työpuita ja haaroja ei voi käyttää")
	row("tailscale", "käyttö puhelimelta yksityisverkossa", "selainta voi käyttää vain tällä koneella")
	if config {
		rows = append(rows, "Asetukset: ~/.fxtive/config.json löytyy · fxtive serve käynnistyy ilman valintoja")
	} else {
		rows = append(rows, "Asetukset: ~/.fxtive/config.json puuttuu · anna projektit ja luvat komennolla fxtive serve tai kirjoita tiedosto (ALOITA-0.12.md)")
	}
	switch {
	case !node:
		rows = append(rows, "Tila: ei käyttövalmis. Asenna Node.js.")
	case models == 0:
		rows = append(rows, "Tila: käyttövalmis käsin siirrettävillä vastauksilla. Yhtään mallia ei ole kirjautuneena.")
	case !vm:
		rows = append(rows, "Tila: käyttövalmis keskusteluun ja ehdotuksiin. Agenttityö vaatii Isolagentin.")
	default:
		rows = append(rows, "Tila: käyttövalmis.")
	}
	return append(rows, "Mallia ei kutsuttu.")
}
func doctor() {
	fmt.Println("Fxtive Agentic Factory", version, runtime.GOOS, runtime.GOARCH)
	look := func(name string) (string, bool) { p, e := exec.LookPath(name); return p, e == nil }
	ask := func(name string, args ...string) (string, bool) {
		cmd := exec.Command(name, args...)
		stop := time.AfterFunc(15*time.Second, func() {
			if cmd.Process != nil {
				_ = cmd.Process.Kill()
			}
		})
		defer stop.Stop()
		out, e := cmd.CombinedOutput()
		return string(out), e == nil
	}
	for _, line := range doctorLines(look, ask, exists(path(home(), ".fxtive", "config.json"))) {
		fmt.Println(line)
	}
	if exists(path(state(), "project.json")) {
		c := load()
		fmt.Println("Projekti:", c.Repo, c.Machine, c.Engine, c.Base)
		c.preflight()
		image(c)
		fmt.Println("GitHub ja testikuva OK.")
	}
}
func usage() {
	fmt.Print(`Fxtive Agentic Factory 0.12.0

  fxtive serve [--claude] [--vm] [--edit] KANSIO ...
  fxtive doctor                 mitä on asennettu ja kirjautuneena, mitä puuttuu
  fxtive configure              asetustiedosto kysymällä: projektit, luvat ja mallit
  fxtive new KANSIO             uusi tyhjä projekti: README, AGENTS.md, package.json ja testiprofiili
  fxtive chat [--fable] [--codex] [--vm] [--edit] [--node-tests] KANSIO   keskustele päätteessä
  fxtive commands [--history] [--edit] [--node-tests] KANSIO   JSON-rivirajapinta
  fxtive verify [--node-tests] [--python-tests] KANSIO   projektin testit erilliskopiossa
  fxtive req [status|why VIITE|impact|brief VIITE…|export] [--json] KANSIO   vaatimusten tila, paluukoodit 0/2/3
  fxtive sweep --node-tests [--files=N] [--max=N] [--json] KANSIO   rikkomiskoe tiedostoille, joilta se puuttuu; ajastettavaksi, paluukoodit 0/3
  fxtive ui-lab KANSIO          luo erillinen käyttöliittymän tyyliprojekti
  fxtive serve --help           keskustelut ja projektit

  fxtive studio                    vertaile ehdotuksia ja vie valinta
  fxtive quality-demo KANSIO       luo itsenäinen laatuesimerkki
  fxtive audit [valinnat] KANSIO   tarkista paikallinen TS-projekti (Node 24)
  fxtive audit --plan KANSIO       tarkista vaatimusten riippuvuudet ennen toteutusta
                               --strict --json --base VANHA --expect SHA256
                               --sources | --refactor | --evidence FILE
  fxtive goal [example|FILE|off]   paikallinen Pulse-vaatimus
  fxtive pulse                     kokeile peliä ilman riippuvuuksia
  fxtive game KANSIO               luo Pulse-pelin pisteytysprojekti
  fxtive export main|NUMERO        vie peliversio mainista tai Issue-haarasta
  fxtive preview KANSIO            staattinen peliversio localhostissa
  fxtive quick "tehtävä"          tarkista ja ehdota suoraan mainiin
  fxtive draft "tehtävä"          sama työ luonnos-PR:ksi
  fxtive draft fable "tehtävä"    vaihda kohde vain tälle luonnokselle
  fxtive context                   näytä viimeisin yhteenveto mainista
  fxtive recap POLKU               tiivistä valittu Claude JSONL mainiin
  fxtive extract POLKU             Claude JSONL, tekstivastaukset paikallisesti
  fxtive note "yhteenveto"         tallenna oma jatkomuistio mainiin
  fxtive sample KANSIO             luo kevyt TypeScript-esimerkki
  fxtive demo                     kokeile offline ilman riippuvuuksia
  fxtive guide                    opastettu aloitus ilman GitHubia
  fxtive report DIR                paikallinen yhteenveto try- ja compare-ajoista
  fxtive compare fable,codex      sama harjoitus kahdelle, kaksi tilauskutsua
  fxtive try claude|fable|codex         oikea synteettinen tehtävä ilman GitHubia
  fxtive install                  kopioi ~/.local/bin/fxtive, ei ylikirjoitusta
  fxtive init UUSI-KANSIO         luo TypeScript-harjoitusprojekti
  fxtive task                     tulosta esimerkkitiketti
  fxtive doctor                   tarkista riippuvuudet
  fxtive build                    rakenna paikallinen Docker-testikuva
  fxtive test                     aja täysi synteettinen Docker-koe
  fxtive vm-init                  luo erillinen Isolagent-profiili
  fxtive vm-build claude|fable|codex    rakenna VM-kuva
  fxtive login claude|fable|codex       kirjaudu virtuaalikoneessa
  fxtive smoke claude|fable|codex       yksi pieni tilauskutsu
  fxtive setup                    yhdistä yksityinen repo, lukitse main
  fxtive plan NUMERO              näytä hyväksyntä paikallisesti
  fxtive start [1-5]              odota hyväksyttyjä töitä
  fxtive once                     tarkista jono kerran
  fxtive status                   näytä paikalliset ajot
  fxtive review NUMERO            tarkista Issue-haara uudelleen
  fxtive resume NUMERO            jatka varmennetusta Git-haarasta
  fxtive license                  Go-lisenssi
`)
}
func main() {
	syscall.Umask(0077)
	if err := guarded(func() { cli(os.Args[1:]) }); err != nil {
		fmt.Fprintln(os.Stderr, "fxtive:", err)
		os.Exit(1)
	}
}
func cli(a []string) {
	if len(a) == 0 {
		usage()
		return
	}
	arg := ""
	if len(a) > 1 {
		arg = a[1]
	}
	if a[0] == "chat" {
		if (len(a) == 1 && !exists(path(home(), ".fxtive", "config.json"))) || (len(a) > 1 && a[1] == "--help") {
			fmt.Println(`fxtive chat [--fable] [--codex] [--vm] [--edit] [--node-tests] KANSIO
fxtive chat [NIMI]   asetustiedoston ~/.fxtive/config.json projekti, mallit ja luvat
Paikallinen keskustelu. /help näyttää komennot. Kummankin mallin voi sallia.
Päätteessä avautuu koko ruudun näkymä: keskustelut, tiedostoselain ja viestikenttä.
--plain pitää rivinäkymän. Putkessa ja skripteissä käytetään aina rivejä.
Ilman mallivalintaa vastaukset liitetään käsin. --edit sallii vahvistetun kirjoituksen.
--node-tests sallii projektikoodin suorituksen testien kautta.
--python-tests sallii myös Python unittest -testit. Niiden prosessia ei rajata.`)
			return
		}
		launchFactory("terminal.mjs", a[1:])
		return
	}
	if a[0] == "configure" {
		launchFactory("configure.mjs", nil)
		return
	}
	if a[0] == "new" {
		launchFactory("scaffold.mjs", a[1:])
		return
	}
	if a[0] == "commands" {
		if len(a) == 1 || a[1] == "--help" {
			fmt.Println(`fxtive commands [--history] [--edit] [--node-tests] KANSIO
JSON Lines v1 · lähetys stdin, vastaus stdout. Aloita rivillä {"v":1,"op":"init"}
--history avaa paikallisen historian, --edit edellyttää historiaa. Malli on käsin.
--node-tests sallii luotetun projektin koodin suorituksen testien kautta.`)
			return
		}
		launchFactory("stdio.mjs", a[1:])
		return
	}
	if a[0] == "verify" {
		launchFactory("verify-cli.mjs", a[1:])
		return
	}
	if a[0] == "sweep" {
		// The automatic break run for a scheduled job on the developer's own machine.
		launchFactory("verify-cli.mjs", a)
		return
	}
	if a[0] == "req" {
		// Requirement status for scripts: stable JSON and exit codes from the same decision as the workspace.
		launchFactory("verify-cli.mjs", a)
		return
	}
	if a[0] == "serve" {
		serveFactory(a[1:])
		return
	}
	if a[0] == "_factory-vm" {
		factoryVM(a[1:])
		return
	}
	if a[0] == "_factory-work" {
		factoryWork(a[1:])
		return
	}
	if a[0] == "_factory-run" {
		factoryRun(a[1:])
		return
	}
	if a[0] == "_factory-stop" && len(a) == 2 {
		vmStop(a[1])
		return
	}
	if a[0] == "studio" {
		studioCLI(a[1:])
		return
	}
	if a[0] == "audit" {
		auditCLI(a[1:])
		return
	}
	if a[0] == "draft" && len(a) == 3 {
		checkEngine(arg)
		cfg := load()
		if provider(cfg.Engine) != provider(arg) && ask("Palvelu vaihtuu. Lähetä tehtävä, kolme projektitiedostoa ja enintään neljä muistiota kohteelle "+arg+"? (kyllä/ei)", "ei") != "kyllä" {
			fmt.Println("Peruttu ennen lähetystä.")
			return
		}
		cfg.Engine = arg
		fmt.Println("Vain tämä luonnos:", cfg.Repo, arg)
		cfg.remote().worker().session("draft", a[2], confirm)
		return
	}
	need(len(a) <= 2, "Liikaa argumentteja")
	switch a[0] {
	case "help", "--help", "-h":
		usage()
	case "version", "--version":
		fmt.Println("Fxtive Agentic Factory", version, runtime.GOOS, runtime.GOARCH)
	case "license":
		fmt.Println(asset("release/GO-LICENSE.txt"))
	case "install":
		install()
	case "guide":
		guide()
	case "report":
		fmt.Print(trialReport(arg))
	case "compare":
		compareLocal(arg)
	case "try":
		tryLocal(arg)
	case "quick", "draft", "note", "context", "recap":
		load().remote().worker().session(a[0], arg, confirm)
	case "ui-lab":
		uiLab(arg)
	case "quality-demo":
		demo := tree("engine/quality-demo")
		demo["native-tests.mjs"] = asset("engine/native-tests.mjs")
		writeNew(arg, demo)
	case "goal":
		goalCommand(arg)
	case "pulse":
		src := asset("engine/game/src/score.ts")
		serveGame(gameFiles(strings.ReplaceAll(src, ": number", ""), "demo"))
	case "game":
		writeNew(arg, tree("engine/game"))
	case "export":
		load().remote().worker().exportPulse(arg)
	case "preview":
		serveGame(readWeb(arg))
	case "sample":
		need(arg != "", "Anna uusi kansio")
		must(os.Mkdir(arg, 0700))
		for k, v := range tree("example-existing") {
			put(path(arg, k), v)
		}
	case "extract":
		extract(arg)
	case "demo":
		demo()
	case "init":
		need(arg != "", "Anna uusi kohdekansio")
		scaffold(arg)
	case "doctor":
		doctor()
	case "task":
		fmt.Print(asset("control/task.txt"))
	case "build":
		build()
	case "test":
		localTest()
	case "vm-init", "vm-build", "login", "smoke":
		vmCommand(a[0], arg)
	case "setup":
		setup()
	case "status":
		status()
	case "start", "once", "plan", "review", "resume":
		queue(a[0], arg)
	default:
		stop("Tuntematon komento. Katso fxtive help.")
	}
}
