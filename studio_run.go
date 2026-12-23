package main

import (
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

func runStudio(dir, targets string, google bool) {
	j, base := readStudio(dir)
	p := j.prompt(base)
	need(len(p) <= 36000, "Tehtävä ylittää 36 kt. Käytä pienempää esimerkkiprojektia.")
	names := strings.Split(targets, ",")
	need(len(names) >= 1 && len(names) <= 4, "1–4 erillistä kohdetta")
	labels := map[string]bool{}
	info := studioEntries(dir)
	need(len(info)+len(names) <= 8, "Enintään 8 ehdotusta")
	for _, name := range names {
		if google {
			need(len(names) == 1 && match("^gemini-[a-z0-9.-]{1,39}$", name) && j.Kind != "asset", "Anna yksi Gemini-mallin nimi. GLB tuodaan tiedostona.")
		} else {
			checkEngine(name)
			need(j.Kind == "ui" || j.Kind == "plan" || j.Kind == "code", "Käytä kuviin google-komentoa tai tiedostotuontia.")
		}
		label := strings.ReplaceAll(name, ".", "_")
		checkLabel(label)
		need(!labels[label] && !exists(path(dir, "entries", label)), "Ehdotus löytyy jo tai nimi toistuu")
		labels[label] = true
	}
	fmt.Printf("Mallille lähetettävä sisältö kokonaisuudessaan (%d tavua)\n%s\n", len(p), readable(p))
	fmt.Println("Kohteet:", targets)
	if google {
		fmt.Println("Google Gemini API · voi aiheuttaa erillisen API-maksun.")
	}
	if ask("Lähetä tehtävä luetelluille malleille? (kyllä/ei)", "ei") != "kyllä" {
		return
	}
	failed := false
	for _, name := range names {
		err := guarded(func() {
			current, now := readStudio(dir)
			need(j == current && j.prompt(now) == p, "Tehtävä muuttui")
			var f Files
			if google {
				key := os.Getenv("GEMINI_API_KEY")
				need(key != "", "GEMINI_API_KEY puuttuu")
				f = googleStudio(name, p, key, j.Kind)
			} else {
				f = studioReply(j.Kind, vm(name, p, false))
			}
			addStudio(dir, strings.ReplaceAll(name, ".", "_"), f)
		})
		if err != nil {
			failed = true
			fmt.Printf("%s: %q\n", name, err.Error())
		}
	}
	need(!failed, "Osa ajoista epäonnistui. Muut säilyivät, ei automaattista uusintaa.")
}
func studioReply(kind, s string) Files {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "\x60\x60\x60") && strings.HasSuffix(s, "\x60\x60\x60") {
		_, body, ok := strings.Cut(s, "\n")
		need(ok, "Virheellinen vastaus")
		s = strings.TrimSpace(strings.TrimSuffix(body, "\x60\x60\x60"))
	}
	switch kind {
	case "plan":
		return Files{"proposal.txt": s}
	case "ui":
		need(strings.HasPrefix(strings.ToLower(s), "<!doctype html"), "HTML puuttuu")
		return Files{"index.html": s}
	case "code":
		uniqueJSON(s)
		return decode[Files](s)
	}
	stop("Tuntematon vastaus")
	return nil
}
func googleStudio(model, prompt, key, kind string) Files {
	client := http.Client{Timeout: 180 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	body := encode(obj{"model": model, "store": false, "input": []obj{{"type": "text", "text": prompt}}})
	req, err := http.NewRequest("POST", "https://generativelanguage.googleapis.com/v1beta/interactions", strings.NewReader(body))
	must(err)
	req.Header.Set("x-goog-api-key", key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Api-Revision", "2026-05-20")
	response, err := client.Do(req)
	need(err == nil, "Google API: yhteys epäonnistui. Tarkista käyttö ennen uutta kutsua.")
	defer response.Body.Close()
	need(response.StatusCode == 200, "Google API HTTP %d", response.StatusCode)
	data, err := io.ReadAll(io.LimitReader(response.Body, 48<<20))
	must(err)
	need(len(data) < 48<<20, "Liian suuri vastaus")
	return googleOutput(string(data), kind)
}
func googleOutput(raw, kind string) Files {
	doc := decode[struct {
		Status string
		Steps  []struct {
			Type    string
			Content []struct {
				Type, Text, Data string
				Mime             string `json:"mime_type"`
			}
		}
	}](raw)
	need(doc.Status == "completed", "Googlen vastaus kesken tai estetty")
	var text strings.Builder
	images := Files{}
	for _, step := range doc.Steps {
		if step.Type != "model_output" {
			continue
		}
		for _, part := range step.Content {
			if part.Type == "text" {
				text.WriteString(part.Text)
			}
			if kind == "image" && part.Type == "image" {
				ext := map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[part.Mime]
				need(ext != "", "Väärä kuvatyyppi")
				b, err := base64.StdEncoding.DecodeString(part.Data)
				must(err)
				need(http.DetectContentType(b) == part.Mime, "Kuvan tiedostomuoto poikkeaa")
				images[fmt.Sprintf("view-%02d.%s", len(images)+1, ext)] = string(b)
			}
		}
	}
	if kind == "image" {
		need(len(images) > 0, "Kuva puuttuu")
		return images
	}
	return studioReply(kind, text.String())
}
