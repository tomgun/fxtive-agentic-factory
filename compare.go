package main

import (
	"fmt"
	"strings"
	"time"
)

type trial struct {
	Target   string
	Status   string
	ModelMS  int64
	Question string  `json:",omitempty"`
	Report   *Report `json:",omitempty"`
}

type comparison struct {
	Version, PromptSHA256, Image string
	Planned                      []string `json:",omitempty"`
	Trials                       []trial
}

func targets(pair string) []string {
	list := strings.Split(pair, ",")
	need(len(list) == 2 && list[0] != list[1], "Valitse kaksi eri kohdetta, esim. fable,codex")
	for _, s := range list {
		checkEngine(s)
	}
	return list
}

func tryLocal(engine string) {
	checkEngine(engine)
	localTrials([]string{engine})
}
func compareLocal(pair string) { localTrials(targets(pair)) }

func localTrials(list []string) {
	c := Config{Profile: "new"}
	base := fixture()
	c.Image = image(c)
	fmt.Println("Tarkistan harjoitusprojektin lähtötason paikallisesti.")
	c.verify(base, nil)
	prompt := c.payload(base, asset("control/task.txt"))
	dir := path(state(), "runs", "try-"+nonce())
	fmt.Println("Paikalliset tulokset:", dir)
	runTrials(dir, list, prompt, c.Image, func(engine string, p string) string { return vm(engine, p, false) }, func(changes Files) (Files, Report) { return c.verify(base, changes) })
}

func runTrials(dir string, list []string, prompt, imageID string, generate func(string, string) string, verify func(Files) (Files, Report)) {
	mkdir(dir)
	result := comparison{Version: version, Planned: list, PromptSHA256: hash(prompt), Image: imageID}
	replace(path(dir, "results.json"), encode(result)+"\n")
	failed := false
	var summary []string
	for _, engine := range list {
		checkEngine(engine)
		fmt.Println("Tilauskutsu:", engine)
		dest := dir
		if len(list) > 1 {
			dest = path(dir, engine)
		}
		t := trial{Target: engine, Status: "invoke-error"}
		err := guarded(func() {
			start := time.Now()
			raw := generate(engine, prompt)
			t.ModelMS = time.Since(start).Milliseconds()
			t.Status = "invalid-reply"
			changes, q := parseReply(Config{Profile: "new"}, raw)
			if q != "" {
				t.Status = "question"
				t.Question = q
				fmt.Printf("Kysymys: %q\n", q)
				return
			}
			t.Status = "storage-error"
			put(path(dest, "answer.json"), encode(changes))
			t.Status = "verification-error"
			files, report := verify(changes)
			t.Status = "storage-error"
			for k, v := range files {
				put(path(dest, "candidate", k), v)
			}
			put(path(dest, "report.json"), encode(report))
			put(path(dest, "status"), "local test passed · "+engine)
			t.Report = &report
			t.Status = "passed"
		})
		if err != nil {
			failed = true
			fmt.Printf("%s · %q\n", engine, err.Error())
		}
		result.Trials = append(result.Trials, t)
		replace(path(dir, "results.json"), encode(result)+"\n")
		if len(list) > 1 {
			summary = append(summary, engine+"="+t.Status)
			replace(path(dir, "status"), "compare · "+strings.Join(summary, " · "))
		}
		fmt.Println(engine, t.Status, t.ModelMS, "ms (VM ja mallikutsu)")
		if t.Report != nil {
			fmt.Println(encode(t.Report))
		}
	}
	need(!failed, "Ainakin yksi ajo epäonnistui. Katso results.json")
}
