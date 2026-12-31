"""List unreviewed blocked trials and bind explicit visual notes to their replay."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

from verify import images
from batch import DOC, WORK, read, digest, sheets

LEDGER = DOC/'guard-review.json'


def pending(rows, reviewed):
    blocked = defaultdict(list)
    for row in rows:
        if row['action'] == 'hold':
            blocked[row['frame']].append([row['id'], row['bid']])
    for key, previous in reviewed.items():
        if sorted(previous['guard']) != sorted(blocked.get(key, [])):
            raise ValueError('Revisit changed road exclusions for '+key)
    return {k: blocked[k] for k in sorted(blocked) if k not in reviewed}


def replay_proof(key, expected):
    folder = WORK/'guarded'/key
    parent = WORK/'relief'/key/'checkpoint.json'
    cp = read(folder/'checkpoint.json')
    src = read(parent)
    labels = {'top','angle','detail'} | {'wall-'+str(b) for _, b in expected}
    files = {name+'-'+mode+'.png' for name in labels for mode in ('before','after')}
    if (sorted(cp['guard']) != sorted(expected) or cp['parent'] != digest(parent)
            or src['tag'] != cp['tag'] or src['landmark'] or src['site']['name'] != key
            or set(cp['shots']) != labels or set(cp['images']) != files
            or any(cp['shots'][k][field] != src['shots'][k][field]
                   for k in labels for field in ('pose','camera'))):
        raise ValueError('Check guarded replay '+key)
    images(folder, cp['images'])
    return cp


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--record', type=Path, help='JSON map from frame ID to visual observation')
    mode.add_argument('--sheets', nargs='+', help='unrecorded frame IDs')
    args = parser.parse_args()
    ledger = read(LEDGER)
    todo = pending(map(json.loads, (DOC/'road-review.jsonl').read_text().splitlines()), ledger)
    if args.record:
        notes = read(args.record)
        if not notes or not set(notes) <= todo.keys():
            raise ValueError('Use only unrecorded blocked frames')
        for key, note in notes.items():
            if not isinstance(note, str) or not note.strip():
                raise ValueError('Missing observation '+key)
            ledger[key] = dict(**replay_proof(key, todo[key]), note=note)
        tmp = LEDGER.with_suffix('.tmp')
        tmp.write_text(json.dumps(ledger, ensure_ascii=False, indent=2)+'\n')
        tmp.replace(LEDGER)
    elif args.sheets:
        for key in args.sheets:
            sheets(WORK/'guarded'/key, replay_proof(key, todo[key]))
    else:
        print(' '.join(todo))
