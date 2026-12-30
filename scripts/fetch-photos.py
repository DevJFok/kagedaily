#!/usr/bin/env python3
"""Our own copies of MadeHere product photos, with a licence record for each.

Run by .github/workflows/fetch-photos.yml. Reads each product's Wikimedia Commons photo, asks Commons
for its author and licence, saves a resized WebP to madehere/photos/ and writes the records to
backend/functions/data/media.json. media/photo-requests.json can name a replacement file for a product
("replace") or ask for candidate pictures to choose from ("review", saved in media/review/).
"""
import datetime, html, io, json, os, re, time, urllib.parse, urllib.request

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://commons.wikimedia.org/w/api.php'
AGENT = 'KageDaily/1.0 (https://kagedaily.com/contact) photo copy script'
PRODUCTS = os.path.join(ROOT, 'backend/functions/data/madehere-products.json')
MEDIA = os.path.join(ROOT, 'backend/functions/data/media.json')
REQUESTS = os.path.join(ROOT, 'media/photo-requests.json')
PHOTOS = os.path.join(ROOT, 'madehere/photos')
REVIEW = os.path.join(ROOT, 'media/review')
TOPICS = os.path.join(ROOT, 'orderup/photos')
# Licences that allow use in an ad-supported game. Anything with NC or ND is refused.
ALLOWED = re.compile(r'^(CC0|CC BY( SA)?( [\d.]+)?( \w\w)?|Public domain|PD.*|No restrictions|Attribution)$', re.I)


def get(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=60) as r:
                return r.read()
        except Exception as err:  # Commons asks busy clients to wait
            if attempt == 3:
                raise
            print('retry', url, err)
            time.sleep(10 * (attempt + 1))


def api(**params):
    params.update(action='query', format='json', formatversion='2')
    for attempt in range(6):
        answer = json.loads(get(API + '?' + urllib.parse.urlencode(params)))
        if 'too-busy' not in str(answer.get('error', '')):
            break
        time.sleep(15 * (attempt + 1))
    return answer


def title_of(url):
    path = urllib.parse.unquote(urllib.parse.urlparse(url).path)
    for mark in ('/wiki/Special:FilePath/', '/wiki/File:'):
        if mark in path:
            return 'File:' + path.split(mark, 1)[1].replace('_', ' ')
    return None


def plain(value):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', value or '')).split())


def info(title):
    page = api(titles=title, prop='imageinfo', iiprop='url|extmetadata|mime', iiurlwidth='960', redirects='1')['query']['pages'][0]
    if 'imageinfo' not in page:
        return None
    return page['title'], page['imageinfo'][0]


def licence_ok(name):
    return bool(ALLOWED.match(name.replace('-', ' '))) and not re.search(r'\b(NC|ND)\b', name.replace('-', ' '), re.I)


def save(data, path):
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGBA')
    flat = Image.new('RGB', im.size, (255, 255, 255))
    flat.paste(im, mask=im.split()[3])
    flat.thumbnail((960, 960))
    for quality in (82, 74, 66, 58, 50):
        out = io.BytesIO()
        flat.save(out, 'WEBP', quality=quality, method=6)
        if out.tell() <= 90 * 1024:
            break
    with open(path, 'wb') as f:
        f.write(out.getvalue())
    return flat.size, out.tell()


def record(title, ii):
    meta = {k: plain(str(v.get('value', ''))) for k, v in ii.get('extmetadata', {}).items()}
    licence = meta.get('LicenseShortName', '')
    return {
        'source': 'wikimedia',
        'source_url': ii.get('descriptionurl', ''),
        'file': title,
        'author': meta.get('Artist', '')[:120] or 'Unknown author',
        'licence': licence,
        'licence_url': meta.get('LicenseUrl', ''),
        'restrictions': meta.get('Restrictions', ''),
        'ad_use_ok': licence_ok(licence),
        'mime': ii.get('mime', ''),
        'date_checked': datetime.date.today().isoformat(),
        'checked_by': 'script, from the Commons record',
    }


def gallery_records(media):
    """Licence records for the Gallery pictures, which already are our own copies. Nothing is downloaded."""
    catalog = json.load(open(os.path.join(ROOT, 'seed/gallery-image-catalog.json')))
    wanted = {}
    for item in catalog:
        path, title = item.get('localPath'), title_of(item.get('sourceUrl', ''))
        if path and title and (media.get(path) or {}).get('for') != item['sourceUrl']:
            wanted[path] = (title, item['sourceUrl'])
    titles = sorted({title for title, _ in wanted.values()})
    found = {}
    for i in range(0, len(titles), 25):
        answer = api(titles='|'.join(titles[i:i + 25]), prop='imageinfo', iiprop='url|extmetadata|mime', redirects='1')
        query = answer.get('query', {})
        back = {x['to']: x['from'] for x in query.get('normalized', []) + query.get('redirects', [])}
        for page in query.get('pages', []):
            if not page.get('imageinfo'):
                continue
            name = page['title']
            while True:
                found[name] = record(page['title'], page['imageinfo'][0])
                if name not in back:
                    break
                name = back.pop(name)
        time.sleep(1.5)
    for path, (title, url) in wanted.items():
        if title in found:
            media[path] = dict(found[title], **{'for': url, 'path': '/' + path, 'game': 'gallery'})
        else:
            print('gallery: no Commons record for', path, title)


def topic_photos(media, wanted, problems):
    """One photo for each OrderUp topic. The request is a Commons file ("File:Name") or a search; a search
    takes the first photograph whose licence allows ad use. Someone still looks at each before it goes live."""
    os.makedirs(TOPICS, exist_ok=True)
    started = time.time()
    for tid, query in wanted.items():
        key = 'topic:' + tid
        path = os.path.join(TOPICS, tid + '.webp')
        if (media.get(key) or {}).get('requested') == query and os.path.exists(path):
            continue
        if time.time() - started > 25 * 60:
            print('topic photos stopped at the time limit, before', tid)
            break
        try:
            if query.startswith('File:'):
                source = dict(titles=query, redirects='1')
            else:
                source = dict(generator='search', gsrsearch=query + ' filetype:bitmap', gsrnamespace='6', gsrlimit='8')
            answer = api(prop='imageinfo', iiprop='url|extmetadata|mime', iiurlwidth='500', **source)
            pages = sorted(answer.get('query', {}).get('pages', []), key=lambda x: x.get('index', 0))
            for page in pages:
                ii = (page.get('imageinfo') or [{}])[0]
                if ii.get('mime') != 'image/jpeg':
                    continue
                entry = record(page['title'], ii)
                if not entry['ad_use_ok'] or entry['restrictions']:
                    continue
                size, size_bytes = save(get(ii.get('thumburl') or ii['url']), path)
                entry.update({'requested': query, 'path': '/orderup/photos/%s.webp' % tid, 'width': size[0],
                              'height': size[1], 'bytes': size_bytes, 'modified': 'resized', 'game': 'orderup'})
                media[key] = entry
                print(tid, entry['file'], entry['licence'])
                break
            else:
                problems[key] = 'no usable photo for: ' + query
        except Exception as err:
            problems[key] = str(err)
        time.sleep(3)


def main():
    os.makedirs(PHOTOS, exist_ok=True)
    products = json.load(open(PRODUCTS))['products']
    requests = json.load(open(REQUESTS))
    media = json.load(open(MEDIA)) if os.path.exists(MEDIA) else {}
    problems = {}
    for p in products:
        pid, url = p['id'], p.get('image')
        wanted = requests.get('replace', {}).get(pid)
        title = wanted or (url and title_of(url))
        removed = requests.get('remove', {}).get(pid)
        if removed:
            media[pid] = {'for': url or '', 'path': '', 'removed': removed, 'date_checked': datetime.date.today().isoformat()}
            copy = os.path.join(PHOTOS, pid + '.webp')
            if os.path.exists(copy):
                os.remove(copy)
            continue
        if not title:
            continue
        old = media.get(pid)
        if old and old.get('for') == url and old.get('requested') == title and os.path.exists(os.path.join(PHOTOS, pid + '.webp')):
            continue
        try:
            found = info(title)
            if not found:
                problems[pid] = 'not found on Commons: ' + title
                continue
            name, ii = found
            entry = record(name, ii)
            # A drawing is not a photo, whatever its licence.
            if ii.get('mime') == 'image/svg+xml':
                problems[pid] = 'is a drawing, not copied: ' + name
                media.pop(pid, None)
                continue
            if not entry['ad_use_ok']:
                problems[pid] = 'licence not accepted: ' + entry['licence']
                media.pop(pid, None)
                continue
            size, size_bytes = save(get(ii.get('thumburl') or ii['url']), os.path.join(PHOTOS, pid + '.webp'))
            entry.update({'for': url or '', 'requested': title, 'path': '/madehere/photos/%s.webp' % pid,
                          'width': size[0], 'height': size[1], 'bytes': size_bytes, 'modified': 'resized',
                          'replaces': bool(wanted)})
            media[pid] = entry
            print(pid, size, size_bytes, entry['licence'], entry['author'])
        except Exception as err:
            problems[pid] = str(err)
        time.sleep(1.5)
    topic_photos(media, requests.get('topics', {}), problems)
    gallery_records(media)
    listing = {}
    started = time.time()
    for pid, query in requests.get('review', {}).items():
        # Commons slows busy clients a lot. Keep what has arrived rather than losing the whole run.
        if time.time() - started > 45 * 60:
            print('review stopped at the time limit, before', pid)
            break
        os.makedirs(REVIEW, exist_ok=True)
        # "Category:Name" lists a Commons category; anything else is a search.
        if query.startswith('wiki:'):
            # The article's own lead picture. Needs no Commons search, which is often too busy.
            try:
                lead = json.loads(get('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode(dict(
                    action='query', format='json', formatversion='2', redirects='1', titles=query[5:],
                    prop='pageimages', piprop='name', pilicense='free'))))['query']['pages'][0].get('pageimage')
            except Exception as err:
                print('review skip', pid, err)
                lead = None
            time.sleep(2)
            if not lead:
                print('review', pid, 0, 'no lead picture')
                listing[pid] = []
                continue
            source = dict(titles='File:' + lead)
        elif query.startswith('Category:'):
            source = dict(generator='categorymembers', gcmtitle=query, gcmtype='file', gcmlimit='24')
        else:
            source = dict(generator='search', gsrsearch=query + ' filetype:bitmap', gsrnamespace='6', gsrlimit='6')
        answer = api(prop='imageinfo', iiprop='url|extmetadata|mime', iiurlwidth='500', **source)
        pages = answer.get('query', {}).get('pages', [])
        pages = [x for x in pages if x.get('imageinfo') and x['imageinfo'][0].get('mime') == 'image/jpeg']
        print('review', pid, len(pages), answer.get('error') or answer.get('warnings') or '')
        listing[pid] = []
        for n, page in enumerate(sorted(pages, key=lambda x: x.get('index', 0))):
            ii = page['imageinfo'][0]
            entry = record(page['title'], ii)
            if not entry['ad_use_ok']:
                continue
            try:
                save(get(ii.get('thumburl') or ii['url']), os.path.join(REVIEW, '%s-%d.webp' % (pid, n)))
                listing[pid].append({'n': n, 'file': page['title'], 'author': entry['author'], 'licence': entry['licence']})
            except Exception as err:
                print('review skip', page['title'], err)
            time.sleep(4)
            if listing[pid]:
                break
    with open(MEDIA, 'w') as f:
        json.dump(dict(sorted(media.items())), f, indent=1, ensure_ascii=False)
        f.write('\n')
    if listing:
        with open(os.path.join(REVIEW, 'listing.json'), 'w') as f:
            json.dump(listing, f, indent=1, ensure_ascii=False)
    print('copied', len(media), 'problems', json.dumps(problems, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
