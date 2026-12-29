package main

import (
	"embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

//go:embed factory/*.mjs factory/web/*
var workspaceFiles embed.FS

func factoryVM(args []string) {
	need(len(args) == 1, "Malli puuttuu")
	checkEngine(args[0])
	input, e := io.ReadAll(io.LimitReader(os.Stdin, 36001))
	must(e)
	need(len(input) > 0 && len(input) <= 36000, "Virheellinen syöte")
	fmt.Print(vm(args[0], string(input), false))
}

func factoryWork(args []string) {
	need(len(args) == 4, "fxtive _factory-work MALLI TYÖKOPIO VUOROT MINUUTIT")
	turns, e1 := strconv.Atoi(args[2])
	minutes, e2 := strconv.Atoi(args[3])
	need(e1 == nil && e2 == nil, "Virheelliset rajat")
	input, e := io.ReadAll(io.LimitReader(os.Stdin, 36001))
	must(e)
	need(len(input) > 0 && len(input) <= 36000, "Virheellinen syöte")
	fmt.Print(vmWork(args[0], string(input), args[1], turns, minutes))
}

func factoryRun(args []string) {
	need(len(args) == 4, "fxtive _factory-run KOPIO ISÄNNÄN_PORTTI VIERAAN_PORTTI MINUUTIT")
	host, e1 := strconv.Atoi(args[1])
	guest, e2 := strconv.Atoi(args[2])
	minutes, e3 := strconv.Atoi(args[3])
	need(e1 == nil && e2 == nil && e3 == nil, "Virheelliset rajat")
	input, e := io.ReadAll(io.LimitReader(os.Stdin, 2001))
	must(e)
	vmRun(strings.TrimSpace(string(input)), args[0], host, guest, minutes)
}

func uiLab(dir string) {
	need(dir != "", "fxtive ui-lab KANSIO")
	files := Files{}
	for _, name := range []string{"index.html", "style.css"} {
		b, e := workspaceFiles.ReadFile("factory/web/" + name)
		must(e)
		files[name] = string(b)
	}
	// Only presentation assets are exported. No host capabilities or controller code.

	page := strings.Replace(files["index.html"], "/style.css", "style.css", 1)
	page = strings.Replace(page, `<script src="/app.js"></script>`, "", 1)
	page = strings.Replace(page, `id="subtitle"></p>`, `id="subtitle">Fxtive Lab · Staattinen tyyliesikatselu</p>`, 1)
	page = strings.Replace(page, `id="projects"></select>`, `id="projects"><option>Fxtive Lab</option></select>`, 1)
	files["index.html"] = page
	files["README.md"] = "# Fxtive Lab\n\nAvaa index.html selaimeen. Tämä on tyylien harjoittelusivu. Säädä style.css-tiedostoa ja päivitä sivu. Käyttöliittymän toiminnot ja palvelinyhteys on jätetty pois. Tarkista tyylit ennen käyttöönottoa komennolla fxtive serve --theme=./style.css PROJEKTI.\n"
	writeNew(dir, files)
	fmt.Println("Fxtive Lab ·", dir)
}

func serveFactory(args []string) {
	home, _ := os.UserHomeDir()
	_, missing := os.Stat(filepath.Join(home, ".fxtive", "config.json"))
	if (len(args) == 0 && missing != nil) || (len(args) > 0 && args[0] == "--help") {
		fmt.Println(`Fxtive Agentic Factory · paikallinen työtila
 fxtive serve   ilman valintoja lukee tiedoston ~/.fxtive/config.json (projektit, portti, mallit, roolit, rajat)
 fxtive serve [--claude] [--codex] [--vm] [--edit] [--node-tests] [--open] KANSIO [TOINEN ...]
 Oletuksena muistiinpanot, käsin siirrettävä keskustelu ja paikalliset tarkistukset.
 --claude   salli erikseen vahvistetut Claude Code -kutsut tällä koneella (Fable, Opus, oletusmalli)
 --codex    salli vahvistettu Codex CLI -kutsu ChatGPT-kirjautumisella
 --codex=MALLI[:TASO]  sama nimetyllä mallilla ja päättelytasolla, esimerkiksi --codex=gpt-6.3-astra:high
 --vm       tarjoa aiemmin määritetty Isolagent (Fable, Claude, Codex)
 --edit     salli tarkastetun muutosjoukon hyväksyminen
 --node-tests  salli tarkistamiesi Node-testien ajo väliaikaisessa kopiossa
 --python-tests  salli myös Python unittest -testien ajo. Niiden prosessia ei rajata
 --theme=POLKU  käytä paikallista tarkistettua CSS-tiedostoa
 --open     avaa työtila Macin selaimessa
 --port=PORTTI  kiinteä portti osoitteessa 127.0.0.1
 --origin=https://NIMI  hyväksy lisäksi tämä yksi osoite, esimerkiksi tailscale serve samalla koneella.
            Vaatii valinnan --port. Avain säilyy tiedostossa ~/.fxtive/remote.key
 Lopeta Ctrl-C. Älä valitse yksityistä ohjainrepoa tai kotihakemistoa.`)
		return
	}
	launchFactory("server.mjs", args)
}

// claudeAuthEnv blocks ambient account overrides. Only FX_CLAUDE_CONFIG_DIR may name
// another Claude config directory. The workspace then verifies and shows that account.
func claudeAuthEnv() []string {
	var env []string
	named := os.Getenv("FX_CLAUDE_CONFIG_DIR")
	if named != "" {
		info, err := os.Stat(named)
		need(filepath.IsAbs(named) && filepath.Clean(named) == named && err == nil && info.IsDir(), "FX_CLAUDE_CONFIG_DIR: anna olemassa olevan Claude-asetuskansion absoluuttinen polku")
		env = append(env, "FX_CLAUDE_CONFIG_DIR="+named, "CLAUDE_CONFIG_DIR="+named)
	}
	for _, key := range []string{"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY", "CLAUDE_CONFIG_DIR"} {
		if v := os.Getenv(key); v != "" && !(key == "CLAUDE_CONFIG_DIR" && v == named) {
			return append(env, "FX_AUTH_OVERRIDE=1")
		}
	}
	return env
}
func launchFactory(entry string, args []string) {
	node, err := exec.LookPath("node")
	need(err == nil, "Asenna Node.js 24")
	node, err = filepath.Abs(node)
	must(err)
	exe, err := os.Executable()
	must(err)
	bin, err := filepath.EvalSymlinks(exe)
	must(err)
	dir, err := os.MkdirTemp("", "fxtive-")
	must(err)
	defer os.RemoveAll(dir)
	for _, base := range []string{"factory", "factory/web"} {
		entries, e := workspaceFiles.ReadDir(base)
		must(e)
		for _, d := range entries {
			if d.IsDir() {
				continue
			}
			k := base + "/" + d.Name()
			data, e := workspaceFiles.ReadFile(k)
			must(e)
			put(path(dir, k), string(data))
		}
	}
	env := cleanEnv("ENG_PROJECT", "LANG", "LC_CTYPE")
	env = append(env, claudeAuthEnv()...)
	for _, key := range []string{"OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL", "CODEX_HOME", "CODEX_ACCESS_TOKEN", "CODEX_AUTH_JSON"} {
		if os.Getenv(key) != "" {
			env = append(env, "FX_CODEX_OVERRIDE=1")
			break
		}
	}
	env = append(env, "FX_BIN="+bin)
	argv := append([]string{node, path(dir, "factory", entry)}, args...)
	// The server owns cleanup after exec. All files are embedded operator assets.
	env = append(env, "FX_RUNTIME="+dir)
	if e := syscall.Exec(node, argv, env); e != nil {
		stop("%s", strings.TrimSpace(e.Error()))
	}
}
