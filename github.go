package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

type Client interface {
	Call(string, string, any) string
}
type GH struct{}

func (GH) Call(method, endpoint string, data any) string {
	args := []string{"api", "--hostname", "github.com", "--method", method, endpoint}
	body := ""
	if data != nil {
		body = encode(data)
		args = append(args, "--input", "-")
	}
	return run(state(), cleanEnv("GH_TOKEN", "GITHUB_TOKEN", "GH_CONFIG_DIR"), body, 60*time.Second, "gh", args...)
}

type remote struct {
	Config
	api Client
}

func (c Config) remote() remote      { return remote{c, GH{}} }
func (r remote) get(s string) string { return r.api.Call("GET", "repos/"+r.Repo+s, nil) }
func (r remote) disabled() {
	a := decode[struct{ Enabled *bool }](r.get("/actions/permissions"))
	need(a.Enabled != nil && !*a.Enabled, "Actions ei ole pois käytöstä. Keskeytetty.")
}
func (r remote) post(s string, data any) string {
	r.disabled()
	return r.api.Call("POST", "repos/"+r.Repo+s, data)
}

type user struct {
	Login, Type string
	ID          int64
}
type ref struct{ Object struct{ SHA string } }
type gitTree struct {
	Truncated bool
	Tree      []struct {
		Path, Mode, Type, SHA string
		Size                  int
	}
}
type commit struct {
	SHA     string
	Tree    struct{ SHA string }
	Parents []struct{ SHA string }
}

func (r remote) inspect() (user, string) {
	acct := decode[user](r.api.Call("GET", "user", nil))
	need(acct.Type == "User" && acct.ID > 0 && acct.Login != "", "Kirjaudu omalla gh-käyttäjällä")
	meta := decode[struct {
		Private bool
		Branch  string `json:"default_branch"`
		Full    string `json:"full_name"`
	}](r.get(""))
	need(meta.Private && meta.Branch == "main" && strings.EqualFold(meta.Full, r.Repo), "Vaaditaan yksityinen repo ja main")
	r.disabled()
	sha := decode[ref](r.get("/git/ref/heads/main")).Object.SHA
	need(match("^[0-9a-f]{40}$", sha), "Virheellinen main")
	return acct, sha
}
func (c Config) preflight() { c.remote().checkBase() }
func (r remote) checkBase() {
	acct, sha := r.inspect()
	need(acct.ID == r.UID && sha == r.Base, "Tili tai main muuttui. Tarkista muutos ja uusi fxtive setup.")
}
func (r remote) treeAt(sha string) gitTree {
	tree := decode[commit](r.get("/git/commits/" + sha)).Tree.SHA
	need(match("^[0-9a-f]{40}$", tree), "Git tree puuttuu")
	t := decode[gitTree](r.get("/git/trees/" + tree + "?recursive=1"))
	need(!t.Truncated && len(t.Tree) > 0, "Git-puu puuttuu tai on liian suuri")
	return t
}
func (r remote) snapshot(sha string) Files {
	tree := r.treeAt(sha)
	allowed := map[string]bool{}
	for _, k := range append(r.keys(), r.extras()...) {
		allowed[k] = true
	}
	files := Files{}
	for _, e := range tree.Tree {
		if !allowed[e.Path] {
			continue
		}
		need(e.Type == "blob" && e.Mode == "100644" && e.Size <= 100000, "Väärä tiedostotyyppi tai koko: %s", e.Path)
		blob := decode[struct{ Encoding, Content string }](r.get("/git/blobs/" + e.SHA))
		need(blob.Encoding == "base64", "Virheellinen blob")
		raw, err := base64.StdEncoding.DecodeString(blob.Content)
		must(err)
		need(utf8.Valid(raw) && len(raw) == e.Size, "Virheellinen tiedosto")
		files[e.Path] = string(raw)
	}
	r.payload(files, "")
	return files
}
func (r remote) makeCommit(branch string, changes Files) string {
	tree := decode[commit](r.get("/git/commits/" + r.Base)).Tree.SHA
	keys := []string{}
	for k := range changes {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	updates := []obj{}
	for _, k := range keys {
		updates = append(updates, obj{"path": k, "type": "blob", "mode": "100644", "content": changes[k]})
	}
	t := decode[commit](r.post("/git/trees", obj{"base_tree": tree, "tree": updates})).SHA
	sha := decode[commit](r.post("/git/commits", obj{"message": "Verified change · " + branch, "tree": t, "parents": []string{r.Base}})).SHA
	need(match("^[0-9a-f]{40}$", sha), "Commit puuttuu")
	return sha
}
func (r remote) checkpoint(branch string, changes Files) string {
	sha := r.makeCommit(branch, changes)
	r.post("/git/refs", obj{"ref": "refs/heads/" + branch, "sha": sha})
	return sha
}
func (r remote) checkpointFiles(branch string, base Files) (string, Files) {
	sha := decode[ref](r.get("/git/ref/heads/" + branch)).Object.SHA
	info := decode[commit](r.get("/git/commits/" + sha))
	need(len(info.Parents) == 1 && info.Parents[0].SHA == r.Base, "Väärä lähtöcommit")
	// Compare every leaf, including symlinks, submodules, permissions and deletions.
	delta := Files{}
	for _, e := range r.treeAt(r.Base).Tree {
		if e.Type != "tree" {
			delta[e.Path] = e.Mode + e.SHA
		}
	}
	for _, e := range r.treeAt(sha).Tree {
		if e.Type != "tree" {
			if delta[e.Path] == e.Mode+e.SHA {
				delete(delta, e.Path)
			} else {
				delta[e.Path] = "changed"
			}
		}
	}
	files := r.snapshot(sha)
	candidate := Files{}
	for _, k := range r.keys() {
		candidate[k] = files[k]
	}
	changes, _ := parseReply(r.Config, encode(obj{"files": candidate}))
	for _, k := range r.extras()[1:] {
		if files[k] != base[k] {
			changes[k] = files[k]
		}
	}
	need(len(delta) == len(changes), "Ylimääräisiä tai puuttuvia muutoksia")
	for k := range changes {
		need(delta[k] == "changed" && files[k] != "", "Virheellinen haara")
	}
	return sha, changes
}
func (r remote) openPR(n int, branch, sha string, report Report) string {
	head := decode[ref](r.get("/git/ref/heads/" + branch)).Object.SHA
	need(sha == head, "Haara muuttui")
	text := fmt.Sprintf("Refs #%d\n\nLocal tests for `%s` · base `%s`\n\n| Check | Result |\n|---|---|\n| TypeScript + AST | pass |\n| Cases | %d |\n| External inputs | %d |\n| Requirement examples | %d |\n| Regression on previous version | confirmed |\n\nImage `%s` · Fxtive %s\n\nReview the diff and full application before merging.", n, sha, r.Base, report.Cases, report.External, report.Requirements, report.Image, version)
	if r.isPulse() {
		text += fmt.Sprintf("\n\nPulse: %v inputs checked for valid scores, %v boundary cases covered. ", report.Consistency["pulseInputs"], report.Consistency["pulseBoundaries"])
	}
	if r.isPulse() {
		if r.Goal == "" {
			text += "No independent score oracle."
		} else {
			need(report.Consistency["goalDigest"] == hash(r.Goal), "Tavoitteen tarkistus puuttuu")
			text += fmt.Sprintf("Verified %s for 51 distances. Goal digest %s", parseGoal(r.Goal).ID, hash(r.Goal))
		}
	}
	if report.Consistency["warning"] != nil {
		text += "\n\n**Consistency warning. See the local report.**"
	}
	title := fmt.Sprintf("Local pilot · #%d", n)
	if n == 0 {
		title = "Quick change · " + branch
		text = strings.TrimPrefix(text, "Refs #0\n\n")
	}
	result := decode[struct {
		URL string `json:"html_url"`
	}](r.post("/pulls", obj{"title": title, "base": "main", "head": branch, "draft": true, "body": text}))
	need(strings.HasPrefix(result.URL, "https://github.com/"), "PR-osoite puuttuu")
	return result.URL
}

func load() Config {
	cfg := decode[Config](get(path(state(), "project.json")))
	cfg.validate()
	return cfg
}
func (c Config) validate() {
	need(match("^[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+$", c.Repo) && !strings.Contains(c.Repo, ".."), "Anna OWNER/REPO")
	need(match("^[a-z0-9][a-z0-9-]{0,22}$", c.Machine), "Virheellinen konenimi")
	checkEngine(c.Engine)
	if c.Goal != "" {
		need(c.isPulse(), "Tavoite vaatii game-profiilin")
		parseGoal(c.Goal)
	}
	need(c.Profile == "new" || c.Profile == "contract" || c.Profile == "adopt" || c.Profile == "light", "Tuntematon profiili")
	c.fields()
}
func setup() {
	mkdir(state())
	c := Config{Repo: ask("Yksityinen GitHub-repo OWNER/REPO", ""), Machine: ask("Tämän koneen yksilöllinen nimi", "mini"), Engine: ask("Tilaus-CLI (claude/fable/codex)", "claude"), Profile: ask("Profiili (new/adopt/contract/light/game)", "new")}
	if c.Profile == "contract" {
		c.Rules = get(ask("Luotetun contract.jsonin polku", ""))
		need(len(c.Rules) <= 32000, "Liian suuri sopimus")
	}
	if c.Profile == "light" {
		c.Rules = encode(map[string]string{"code": ask("TypeScript", "src/domain/seat.ts"), "cases": ask("Testit", "tests/seat.json"), "spec": ask("Dokumentti", "docs/seat.md"), "function": ask("Funktio", "available")})
	}
	if c.Profile == "game" {
		c.Profile = "light"
		c.Rules = gameRules
	}
	c.validate()
	owner, sha := c.remote().inspect()
	c.UID = owner.ID
	c.Owner = owner.Login
	c.Base = sha
	fmt.Printf("Tili %s · main %s\nMallille annetaan hyväksytyn tiketin lisäksi vain %v\n", c.Owner, sha, c.keys())
	c.Image = image(c)
	files := c.remote().snapshot(sha)
	_, rep := c.verify(files, nil)
	fmt.Println("Lähtötason tarkistus:", encode(rep))
	need(ask("Tallenna aktiiviseksi paikalliseksi projektiksi ja korvaa aiempi valinta? (kyllä/ei)", "ei") == "kyllä", "Ei tallennettu")
	replace(path(state(), "project.json"), encode(c))
	fmt.Println("Ilman Issuea: fxtive quick tai fxtive draft ja tehtävä lainausmerkeissä.")
	fmt.Printf("Valmis. Kirjoita tikettiin /eng plan %s %s ja käynnistä fxtive start\n", c.Machine, c.Engine)
}
func status() {
	fmt.Println("Fxtive Agentic Factory", version)
	if exists(path(state(), "project.json")) {
		c := load()
		fmt.Println(c.Repo, c.Base, c.Machine, c.Engine, c.Owner)
		if c.Goal != "" {
			fmt.Println("Pulse:", parseGoal(c.Goal).ID, hash(c.Goal))
		}
	}
	entries, err := os.ReadDir(path(state(), "runs"))
	if os.IsNotExist(err) {
		return
	}
	must(err)
	for _, e := range entries {
		p := path(state(), "runs", e.Name(), "status")
		if exists(p) {
			fmt.Println(e.Name(), get(p))
			if q := path(state(), "runs", e.Name(), "question.json"); exists(q) {
				fmt.Printf("  %q\n", decode[map[string]string](get(q))["question"])
			}
		}
	}
}
