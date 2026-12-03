"""Download Freesound HQ previews + licence info for a list of sound ids (the sources in docs/audio/sources.md).
Usage: freesound_fetch.py OUTDIR id [id ...]  -> OUTDIR/<id>.mp3 and OUTDIR/manifest.tsv"""
import re, sys, os, time, html, urllib.request
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) ResurrectionGuysAudioSourcing/0.1"}
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rows = []
for sid in sys.argv[2:]:
    try:
        r = urllib.request.urlopen(urllib.request.Request(f"https://freesound.org/s/{sid}/", headers=UA), timeout=30)
        page = r.read().decode("utf-8", "replace"); url = r.geturl()
        lic = re.search(r'href="(https?://creativecommons\.org/[^"]+)"', page)
        title = re.search(r'<meta property="og:title" content="([^"]*)"', page)
        user = re.search(r'/people/([^/"]+)/sounds/' + sid, url + page)
        mp3 = re.search(r'https://cdn\.freesound\.org/previews/\d+/' + sid + r'_\d+-hq\.mp3', page)
        if not mp3:
            lq = re.search(r'https://cdn\.freesound\.org/previews/\d+/' + sid + r'_\d+-lq\.mp3', page)
            mp3 = lq and re.match(r'.*', lq.group(0).replace("-lq.", "-hq."))
        data = urllib.request.urlopen(urllib.request.Request(mp3.group(0), headers=UA), timeout=60).read()
        open(os.path.join(out, f"{sid}.mp3"), "wb").write(data)
        rows.append("\t".join([sid, html.unescape(title.group(1)) if title else "?", user.group(1) if user else "?",
                               lic.group(1) if lic else "?", url, mp3.group(0)]))
        print("ok", rows[-1])
    except Exception as e:
        print("FAIL", sid, e)
    time.sleep(1.0)
with open(os.path.join(out, "manifest.tsv"), "a") as f:
    f.write("".join(r + "\n" for r in rows))
