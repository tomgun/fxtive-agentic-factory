package main

import (
	"fmt"
	"os/exec"
)

func demo() {
	c := Config{Repo: "demo/room", Machine: "mini", Engine: "claude", Base: "offline-demo", Profile: "new"}
	i := Issue{Number: 1, Title: "Palaa lukittuun pelihuoneeseen", Body: asset("control/task.txt"), State: "open"}
	base := fixture()
	_, _ = parseReply(c, asset("engine/answer.json"))
	fmt.Println("ENG · OFFLINE-KOKEILU · ei verkkoa, tiedostomuutoksia tai mallikutsuja")
	fmt.Println("1  GitHub Issue #1:", i.Title)
	fmt.Println("2  Suunnitelmapyyntö:", c.request())
	fmt.Println("3  Vain esimerkki hyväksynnästä:", c.command(i))
	fmt.Println("4  Lähetettävä konteksti:", len(c.payload(base, i.task())), "tavua")
	fmt.Println("5  Tarkistettu mallivastauksen rakenne. Kokeilen lisäksi kiellettyä muutosta.")
	bad := decode[struct{ Files Files }](asset("engine/answer.json"))
	bad.Files[".github/workflows/test.yml"] = "unexpected"
	need(guarded(func() { parseReply(c, encode(bad)) }) != nil, "Suojaus epäonnistui")
	fmt.Println("6  Torjuttu: .github/workflows/test.yml")
	fmt.Println("7  PR:n esimerkkihaara:", c.branch(i))
	fmt.Println("Luo harjoitusprojekti: fxtive init room-demo · Oikeat paikalliset testit: fxtive build ja fxtive test")
}

// A real one-shot without any GitHub activity. Only the baked-in example is shared.
func guide() {
	fmt.Println("Aloitetaan synteettisellä aineistolla. Ei GitHub-yhteyttä tai mallikutsuja.")
	demo()
	for _, tool := range []string{"docker", "isolagent"} {
		if _, err := exec.LookPath(tool); err != nil {
			fmt.Println("Puuttuu:", tool, "· katso ALOITA.md ja jatka sitten fxtive guide")
			return
		}
	}
	if ask("Rakenna ja testaa paikallinen Docker-kuva? Lataa riippuvuuksia. (kyllä/ei)", "ei") != "kyllä" {
		return
	}
	build()
	localTest()
	engine := ask("Tilaus (claude/fable/codex)", "claude")
	checkEngine(engine)
	vmCommand("vm-init", "")
	if ask("Tarkistitko profiilin? Rakenna VM verkon avulla? (kyllä/ei)", "ei") != "kyllä" {
		return
	}
	vmCommand("vm-build", engine)
	if ask("Avaa tilauskirjautuminen vieraskoneessa? (kyllä/ei)", "ei") != "kyllä" {
		return
	}
	vmCommand("login", engine)
	fmt.Println("Kun olet tarkistanut tilauksen lisäkulurajat, aja: fxtive try", engine)
}
