"""List CC0 / CC-BY Freesound results with their preview URLs (temporary CI helper; the agent cloud can't reach Freesound).
Usage: freesound_search.py "query" ...    Prints: id | licence | user | duration | name | preview-hq-mp3"""
import re, sys, time, urllib.parse, urllib.request, html
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) ResurrectionGuysAudioSourcing/0.1"}
def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode("utf-8", "replace")
for q in sys.argv[1:]:
    print(f"\n### {q}", flush=True)
    for lic in ('"Creative Commons 0"', '"Attribution"'):
        url = "https://freesound.org/search/?" + urllib.parse.urlencode({"q": q, "f": f"license:{lic}", "s": "Rating highest first"})
        try:
            page = fetch(url)
        except Exception as e:
            print("ERR", e); continue
        # each result carries data-sound-id ... preview mp3 urls in data-mp3
        for m in re.finditer(r'data-sound-id="(\d+)".{0,4000}?', page, re.S):
            pass
        blocks = re.split(r'(?=<div[^>]+class="[^"]*bw-search__result)', page)
        n = 0
        for b in blocks:
            sid = re.search(r'/sounds/(\d+)/', b)
            mp3 = re.search(r'data-mp3="([^"]+)"', b)
            if not (sid and mp3): continue
            user = re.search(r'/people/([^/"]+)/sounds/\d+', b)
            title = re.search(r'title="([^"]+)"[^>]*href="/people/[^"]+/sounds/\d+/', b) or re.search(r'href="/people/[^"]+/sounds/\d+/"[^>]*>([^<]+)<', b)
            dur = re.search(r'data-duration="([\d.]+)"', b)
            print(f"{sid.group(1)} | {lic.strip(chr(34))} | {user.group(1) if user else '?'} | {dur.group(1)[:5] if dur else '?'}s | {html.unescape(title.group(1)).strip()[:50] if title else '?'} | {mp3.group(1)}")
            n += 1
            if n >= 12: break
        if n == 0: print("no parse; page len", len(page), page[:300].replace("\n", " "))
        time.sleep(1.5)
