"""Search Wikimedia Commons for freely licensed audio (used by a temporary CI job; the agent cloud can't reach Commons).
Prints one line per file: title | licence | artist | duration s | size | url"""
import json, sys, urllib.parse, urllib.request, re, html
API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "ResurrectionGuysAudioSourcing/0.1 (game dev; github actions)"}
def get(params):
    params = dict(params, format="json")
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers=UA)
    return json.load(urllib.request.urlopen(req, timeout=30))
def strip(s): return html.unescape(re.sub("<[^>]+>", "", s or "")).strip()[:60]
for term in sys.argv[1:]:
    print(f"\n### {term}")
    r = get({"action": "query", "list": "search", "srnamespace": 6, "srlimit": 25,
             "srsearch": f"{term} filetype:audio"})
    titles = [h["title"] for h in r["query"]["search"]]
    if not titles: continue
    r = get({"action": "query", "titles": "|".join(titles), "prop": "imageinfo",
             "iiprop": "url|size|extmetadata|metadata"})
    for p in r["query"]["pages"].values():
        ii = (p.get("imageinfo") or [{}])[0]; em = ii.get("extmetadata", {})
        md = {m["name"]: m["value"] for m in (ii.get("metadata") or []) if isinstance(m, dict) and "name" in m}
        dur = md.get("length") or md.get("playtime_seconds") or "?"
        try: dur = f"{float(dur):.1f}"
        except Exception: pass
        lic = em.get("LicenseShortName", {}).get("value", "?")
        print(f"{p['title']} | {lic} | {strip(em.get('Artist',{}).get('value'))} | {dur}s | {ii.get('size')} | {ii.get('url')}")
