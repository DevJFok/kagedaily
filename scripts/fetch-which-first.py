#!/usr/bin/env python3
"""Copies Which First pictures from Wikimedia Commons with their licence records, and checks each year
appears in the Wikipedia article it came from. Run by .github/workflows/fetch-which-first.yml."""
import importlib.util, json, os, re, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('fp', os.path.join(ROOT, 'scripts/fetch-photos.py'))
fp = importlib.util.module_from_spec(spec); spec.loader.exec_module(fp)
OUT = os.path.join(ROOT, 'which-first/images')
CREDITS = os.path.join(ROOT, 'which-first/images/credits.json')
EXISTING = ['gutenberg-1455', 'telephone-1876', 'wright-1903', 'edison-bulb-1879', 'baird-tv-1928', 'transistor-1947',
            'sputnik', 'hubble-1990', 'www-1990', 'berlin-wall-1989', 'titanic-1912', 'apollo11-1969', 'pearl-harbor',
            'challenger', 'chernobyl']


def wiki(**params):
    params.update(action='query', format='json', formatversion='2', redirects='1')
    return json.loads(fp.get('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode(params)))


def main():
    data = json.load(open(os.path.join(ROOT, 'media/which-first-photos.json')))
    credits = json.load(open(CREDITS)) if os.path.exists(CREDITS) else {}
    problems = {}
    # Licence records for the pictures already in the folder, from the Commons links in SOURCES.md.
    sources = open(os.path.join(OUT, 'SOURCES.md'), encoding='utf8').read()
    for name in EXISTING:
        m = re.search(r'`%s\.jpg`.*?\((https://commons\.wikimedia\.org/wiki/File:.*?)\) \|' % re.escape(name), sources)
        key = 'images/%s.jpg' % name
        if key in credits or not m:
            continue
        found = fp.info(fp.title_of(m.group(1)))
        if found:
            rec = fp.record(*found)
            credits[key] = {k: rec[k] for k in ('author', 'licence', 'licence_url', 'source_url', 'ad_use_ok')}
        else:
            problems[name] = 'no Commons record'
        time.sleep(1.5)
    listing = {}
    from PIL import Image
    import io
    review = os.path.join(ROOT, 'media/wf-review')
    started = time.time()
    for key, article in data.get('review', {}).items():
        if key in data['files'] or time.time() - started > 15 * 60:
            continue
        os.makedirs(review, exist_ok=True)
        try:
            page = wiki(titles=article, prop='images', imlimit='100')['query']['pages'][0]
            titles = [i['title'] for i in page.get('images', []) if re.search(r'\.jpe?g$', i['title'], re.I)][:25]
            if not titles:
                print('review', key, 'no pictures'); continue
            answer = fp.api(titles='|'.join(titles), prop='imageinfo', iiprop='url|extmetadata|mime', iiurlwidth='330')
            n = 0
            for found in answer.get('query', {}).get('pages', []):
                ii = found.get('imageinfo', [None])[0]
                if not ii or not fp.record(found['title'], ii)['ad_use_ok']:
                    continue
                im = Image.open(io.BytesIO(fp.get(ii['thumburl']))).convert('RGB')
                im.save(os.path.join(review, '%s-%d.jpg' % (key, n)), 'JPEG', quality=65)
                listing.setdefault(key, []).append(found['title'])
                n += 1
                time.sleep(1)
                if n == 8:
                    break
            print('review', key, n, flush=True)
        except Exception as err:
            print('review failed', key, err)
    if listing:
        with open(os.path.join(review, 'listing.json'), 'w', encoding='utf8') as f:
            json.dump(listing, f, indent=1, ensure_ascii=False)
    for pack in data['packs']:
        for pair in pack['pairs']:
            for item in pair:
                key = 'images/%s.jpg' % item['key']
                if item['key'] == 'sputnik':
                    continue
                want = data['files'].get(item['key'])
                if key in credits and os.path.exists(os.path.join(ROOT, 'which-first', key)) and credits[key].get('requested') == want:
                    continue
                try:
                    page = wiki(titles=item['wiki'], prop='pageimages|extracts', piprop='name', explaintext='1')['query']['pages'][0]
                    text = page.get('extract', '')
                    if not re.search(r'(?<!\d)%d(?!\d)' % item['year'], text):
                        problems[item['key']] = 'year %d not found in article %s' % (item['year'], item['wiki'])
                    title = want or ('File:' + page['pageimage'].replace('_', ' '))
                    found = fp.info(title)
                    if not found:
                        problems[item['key']] = 'not on Commons: ' + title
                        continue
                    name, ii = found
                    rec = fp.record(name, ii)
                    if ii.get('mime') == 'image/svg+xml' or not rec['ad_use_ok']:
                        problems[item['key']] = 'refused (%s, %s): %s' % (ii.get('mime'), rec['licence'], name)
                        continue
                    tmp = os.path.join(OUT, item['key'] + '.jpg')
                    from PIL import Image, ImageOps
                    import io
                    im = ImageOps.exif_transpose(Image.open(io.BytesIO(fp.get(ii.get('thumburl') or ii['url'])))).convert('RGBA')
                    flat = Image.new('RGB', im.size, (255, 255, 255)); flat.paste(im, mask=im.split()[3])
                    flat.thumbnail((720, 720))
                    flat.save(tmp, 'JPEG', quality=78, optimize=True, progressive=True)
                    credits[key] = {k: rec[k] for k in ('author', 'licence', 'licence_url', 'source_url', 'ad_use_ok')}
                    credits[key]['file'] = name
                    credits[key]['requested'] = want
                    print(item['key'], name, rec['licence'])
                except Exception as err:
                    problems[item['key']] = str(err)
                time.sleep(2)
        with open(CREDITS, 'w', encoding='utf8') as f:
            json.dump(dict(sorted(credits.items())), f, indent=1, ensure_ascii=False); f.write('\n')
    with open(os.path.join(ROOT, 'media/which-first-problems.json'), 'w') as f:
        json.dump(problems, f, indent=1, ensure_ascii=False)
    print('records', len(credits), 'problems', json.dumps(problems, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
