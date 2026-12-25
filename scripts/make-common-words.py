"""Writes staircase/common.txt: everyday English words, most common first.

A Staircase word that is not in this list counts as uncommon (gold), and the list's order picks
the example words shown after a round. Source: wordfreq 3.x (data CC BY-SA 4.0), credited on About.
Run: pip install wordfreq && python3 scripts/make-common-words.py
"""
import os
import re

from wordfreq import top_n_list, zipf_frequency

CUTOFF = 2.8  # Zipf scale: giraffe 3.3 and walrus 3.0 are common, pangolin 2.4 and okapi 1.9 are not

words = [w for w in top_n_list('en', 200000)
         if re.fullmatch('[a-z]{3,30}', w) and zipf_frequency(w, 'en') >= CUTOFF]
path = os.path.join(os.path.dirname(__file__), '..', 'staircase', 'common.txt')
with open(path, 'w') as out:
    out.write('\n'.join(words) + '\n')
print(len(words), 'words')
