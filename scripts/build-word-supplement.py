"""Writes the two word lists Word Chain uses on top of the shared word database.

word-chain/extra-words.js  Everyday words the database or WordNet misses (took, women, because):
                           in the public-domain ENABLE list AND among wordfreq's 90,000 most frequent words.
word-chain/uncommon.txt    Words one step less common than Staircase's list (Zipf 2.0 to 2.8). They earn
                           "uncommon"; anything rarer earns "rare". Staircase's own list counts as common.
scripts/word-supplement-block.txt holds profanity and slurs (rating 2 in the MIT-licensed `cuss` package)
that are never added. Banned words are also removed in the game itself.

Run: pip install wordfreq && python3 scripts/build-word-supplement.py path/to/enable1.txt
"""
import os
import re
import sys

from wordfreq import top_n_list, zipf_frequency

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def read(path):
    with open(os.path.join(ROOT, path)) as f:
        return set(f.read().split())


with open(sys.argv[1]) as f:
    enable = set(f.read().split())
blocked = read('scripts/word-supplement-block.txt')
# Inflections of a blocked word are blocked too.
blocked |= {w + e for w in set(blocked) for e in ('s', 'es', 'ed', 'er', 'ers', 'ing')}
extra = sorted(w for w in top_n_list('en', 90000) if w in enable and w not in blocked and re.fullmatch('[a-z]{2,30}', w))
with open(os.path.join(ROOT, 'word-chain/extra-words.js'), 'w') as out:
    out.write('/* Everyday words: ENABLE (public domain) filtered to wordfreq\'s top 90,000 (CC BY-SA 4.0). '
              'Built by scripts/build-word-supplement.py. */\n'
              "(function (root) {\n  root.WordChainExtra = '" + ' '.join(extra) + "'.split(' ');\n"
              '  if (typeof module !== \'undefined\' && module.exports) module.exports = root.WordChainExtra;\n'
              "})(typeof window !== 'undefined' ? window : globalThis);\n")

common = read('staircase/common.txt')
band = [w for w in top_n_list('en', 400000)
        if re.fullmatch('[a-z]{3,30}', w) and w not in common and 2.0 <= zipf_frequency(w, 'en') < 2.8]
with open(os.path.join(ROOT, 'word-chain/uncommon.txt'), 'w') as out:
    out.write('\n'.join(band) + '\n')
print(len(extra), 'extra words,', len(band), 'uncommon words')
