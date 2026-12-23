package main

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

type Issue struct {
	Number             int
	Title, Body, State string
	Comments           int
	PR                 any `json:"pull_request"`
}
type Comment struct {
	ID      int64
	User    user
	Body    string
	URL     string `json:"issue_url"`
	Created string `json:"created_at"`
	Updated string `json:"updated_at"`
}

func (i Issue) task() string { return i.Title + "\n" + i.Body }
func (i Issue) validate() {
	need(i.State == "open" && i.PR == nil && i.Number > 0 && i.Comments <= 100, "Tarvitaan avoin Issue, enintään 100 kommenttia")
}
func (i Issue) endpoint() string { return fmt.Sprintf("/issues/%d", i.Number) }
func (r remote) issue(n int) Issue {
	i := decode[Issue](r.get(fmt.Sprintf("/issues/%d", n)))
	i.validate()
	need(i.Number == n, "Väärä tiketti")
	return i
}
func (r remote) note(i Issue, msg string) {
	r.post(i.endpoint()+"/comments", obj{"body": "**eng · " + r.Machine + "** " + msg})
}
func (c Config) key(i Issue) string {
	return hash(encode([]any{version, c.Repo, c.Base, c.Profile, c.Rules, c.Goal, i.Number, i.Title, i.Body}))[:20]
}
func (c Config) branch(i Issue) string { return fmt.Sprintf("eng/issue-%d-%s", i.Number, c.key(i)) }
func (c Config) command(i Issue) string {
	return "/eng run " + c.Machine + " " + c.Engine + " " + hash(c.key(i) + " " + c.Machine + " " + c.Engine)[:24]
}
func (c Config) request() string { return "/eng plan " + c.Machine + " " + c.Engine }
func (c Config) valid(x Comment) bool {
	return x.User.ID == c.UID && x.User.Type == "User" && x.ID > 0 && x.Created != "" && x.Created == x.Updated
}
func (r remote) current(i Issue, x Comment) bool {
	cur := r.issue(i.Number)
	if cur.task() != i.task() {
		return false
	}
	items := decode[[]Comment](r.get(i.endpoint() + "/comments?per_page=100"))
	if len(items) != cur.Comments {
		return false
	}
	for j := len(items) - 1; j >= 0; j-- {
		y := items[j]
		if y.User.ID != r.UID || strings.HasPrefix(y.Body, "**eng · ") {
			continue
		}
		return r.valid(y) && y.ID == x.ID && y.Body == x.Body
	}
	return false
}
func number(s string) int {
	n, e := strconv.Atoi(s)
	must(e)
	need(n > 0, "Virheellinen numero")
	return n
}
func (r remote) plan(i Issue) string {
	goal := ""
	if r.Goal != "" {
		goal = fmt.Sprintf("Pulse-tavoite %s · %s\n\n", parseGoal(r.Goal).ID, hash(r.Goal))
	}
	return goal + fmt.Sprintf("Issue #%d · pohja `%.12s` · CLI `%s`.\n\nSallitut tiedostot: `%s`.\n\nTarkista tiketin sisältö ja tiedostot. Hyväksy mallikutsu, paikalliset testit ja luonnos-PR lisäämällä erillinen kommentti:\n\n    %s", i.Number, r.Base, r.Engine, strings.Join(r.keys(), "`, `"), r.command(i))
}

type worker struct {
	remote
	check    func(Files, Files) (Files, Report)
	generate func(string) string
}

func (r remote) worker() worker {
	return worker{r, r.verify, func(p string) string { return vm(r.Engine, p, false) }}
}
func (w worker) cycle() bool {
	w.checkBase()
	list := decode[[]Comment](w.get("/issues/comments?sort=created&direction=desc&per_page=50"))
	for _, x := range list {
		if !w.valid(x) {
			continue
		}
		body := strings.TrimSpace(x.Body)
		if body != w.request() && !strings.HasPrefix(body, "/eng run "+w.Machine+" "+w.Engine+" ") {
			continue
		}
		runID := fmt.Sprintf("%d-%s", x.ID, w.Machine)
		dir := path(state(), "runs", runID)
		if exists(dir) {
			continue
		}
		n := number(x.URL[strings.LastIndex(x.URL, "/")+1:])
		i := w.issue(n)
		if !w.current(i, x) {
			continue
		}
		mkdir(path(state(), "runs"))
		must(os.Mkdir(dir, 0700))
		set := func(s string) {
			replace(path(dir, "status"), fmt.Sprintf("%s %s #%d %s", time.Now().Format(time.RFC3339), w.Repo, n, s))
		}
		if body == w.request() {
			w.note(i, w.plan(i))
			set("approval requested")
			fmt.Println("Odottaa hyväksyntää:", n)
			continue
		}
		if body != w.command(i) {
			set("stale")
			w.note(i, "Vanhentunut hyväksyntä. Luo uusi suunnitelma.")
			continue
		}
		guard := func() { w.checkBase(); need(w.current(i, x), "Hyväksyntä peruttu tai vanhentunut") }
		failed := true
		defer func() {
			if failed {
				set("stopped · check " + w.branch(i))
				_ = guarded(func() {
					if w.current(i, x) {
						w.note(i, "Ajo pysähtyi. Tarkista paikallinen tila ja mahdollinen haara ennen uutta hyväksyntää.")
					}
				})
			}
		}()
		set("preflight")
		guard()
		// One published checkpoint per issue + task + base, independent of machine.
		refs := decode[[]ref](w.get("/git/matching-refs/heads/" + w.branch(i)))
		need(len(refs) == 0, "Tarkistettu haara on jo olemassa. Käytä fxtive resume %d", n)
		base := w.snapshot(w.Base)
		w.check(base, nil)
		guard()
		w.note(i, "Toteutus käynnistyy · "+w.Engine)
		set("implementing")
		raw := w.generate(w.payload(base, i.task()))
		changes, q := parseReply(w.Config, raw)
		if q != "" {
			put(path(dir, "question.json"), encode(obj{"question": q}))
			guard()
			w.note(i, "Tarvitaan tarkennus. Kysymys on paikallisesti ajossa "+runID+". Täydennä tiketti ja pyydä uusi suunnitelma.")
			fmt.Println("Kysymys:", strconv.Quote(q))
			set("question")
			failed = false
			return true
		}
		put(path(dir, "answer.json"), encode(changes))
		guard()
		w.note(i, "Ehdotus saatu. Ajan paikallisia tarkistuksia.")
		set("verifying")
		out, report := w.check(base, changes)
		put(path(dir, "report.json"), encode(report))
		guard()
		branch := w.branch(i)
		sha := w.checkpoint(branch, out)
		set("checkpoint " + branch + " " + sha)
		guard()
		url := w.openPR(n, branch, sha, report)
		set("draft " + url)
		failed = false
		fmt.Println(url)
		w.note(i, "Luonnos-PR valmis: "+url)
		return true
	}
	return false
}
func (w worker) resume(n int, publish bool) {
	w.checkBase()
	i := w.issue(n)
	branch := w.branch(i)
	base := w.snapshot(w.Base)
	sha, files := w.checkpointFiles(branch, base)
	w.check(base, nil)
	changes := Files{}
	for _, p := range w.keys() {
		changes[p] = files[p]
	}
	out, report := w.check(base, changes)
	need(encode(out) == encode(files), "Tuotetut tiedostot eivät täsmää")
	fmt.Println("Tarkistettu", branch, sha, encode(report))
	if !publish {
		return
	}
	need(ask("Avaa tästä commitista luonnos-PR? (kyllä/ei)", "ei") == "kyllä", "Ei julkaistu")
	w.checkBase()
	need(w.issue(n).task() == i.task(), "Tiketti vaihtui")
	fmt.Println(w.openPR(n, branch, sha, report))
}
func queue(action, arg string) {
	c := load()
	r := c.remote()
	w := r.worker()
	if action == "plan" {
		r.checkBase()
		fmt.Println(r.plan(r.issue(number(arg))))
		return
	}
	if action == "resume" || action == "review" {
		w.resume(number(arg), action == "resume")
		return
	}
	left := 1
	if arg != "" {
		left = number(arg)
		need(left <= 5, "Enintään viisi ajoa")
	}
	fmt.Println("Kuuntelu:", c.Repo, c.Machine, "· hyväksyntäpyyntö:", c.request(), "· lopeta Ctrl-C")
	for left > 0 {
		if w.cycle() {
			left--
		}
		if action == "once" || left == 0 {
			return
		}
		time.Sleep(120 * time.Second)
	}
}
