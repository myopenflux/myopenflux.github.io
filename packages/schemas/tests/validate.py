"""Reference offline validator; production TS port must enforce same rules.
Install dependency: pip install jsonschema[format] ; python tests/validate.py examples/library.mof
No network, no media verification, no publication.
"""
import json, sys, re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl
from jsonschema import Draft202012Validator, FormatChecker
ROOT=Path(__file__).resolve().parents[1]
SCHEMA=json.loads((ROOT/'schemas/mof-1.0.schema.json').read_text())
Draft202012Validator.check_schema(SCHEMA)
VALIDATOR=Draft202012Validator(SCHEMA,format_checker=FormatChecker())
def require(ok,msg):
    if not ok: raise ValueError(msg)
def unique(rows,key='id'):
    ids=[r[key] for r in rows]
    require(len(ids)==len(set(ids)),f'Duplicate {key}')
    return set(ids)
def playlist(pl,allowed):
    unique(pl['items'])
    for item in pl['items']:
        require(item['mediaId'] in allowed,'Unresolved playlist media reference')
    if pl.get('mode')=='smart':
        require(bool(pl.get('filter')),'Smart playlist requires filter')
        require(not pl['items'],'Smart playlist stores filter, not manual entries')
    elif pl.get('mode')=='manual':
        require('filter' not in pl,'Manual playlist cannot have smart filter')
def lib(l):
    allowed=unique(l['media']); unique(l['playlists'])
    for pl in l['playlists']: playlist(pl,allowed)
def urls(o):
    if isinstance(o,list):
        for v in o: urls(v)
    elif isinstance(o,dict):
        for k,v in o.items():
            if k in ('url','coverUrl','catalogUrl'):
                u=urlsplit(v)
                require(u.scheme=='https' and u.hostname and not u.username and not u.password,'Invalid URL or embedded credentials')
                require(not any(re.search(r'(^|[-_])(token|secret|signature|password|credential|api[-_]?key|sig|authorization)([-_]|$)',key,re.I) for key,_ in parse_qsl(u.query,keep_blank_values=True)),'Potential secret in URL query')
            if k in ('updatedAt','publishedAt','archivedAt','startedAt','endedAt'):
                require(isinstance(v,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z',v), 'UTC timestamp required')
                datetime.fromisoformat(v[:-1]+'+00:00')
            if k=='provider' and v=='local':
                require('fileRef' in o and 'url' not in o,'Local file reference cannot be URL')
            urls(v)
def reference_count(o):
    if isinstance(o,list):return len(o)+sum(reference_count(v) for v in o)
    if isinstance(o,dict):return sum(reference_count(v) for v in o.values())
    return 0
def validate(d):
    VALIDATOR.validate(d); urls(d)
    require(reference_count(d)<=100000,'Combined array entries exceed 100000')
    k=d['kind']
    if k=='media': pass
    elif k=='playlist': playlist(d['playlist'],unique(d['media']))
    elif k=='library': lib(d)
    elif k=='bundle':
        ids=[l['library']['id'] for l in d['libraries']]
        require(len(ids)==len(set(ids)),'Duplicate library ID')
        for l in d['libraries']: lib(l)
    elif k=='personal-backup':
        allowed=unique(d['media'])
        ids=[l['library']['id'] for l in d['libraries']]
        require(len(ids)==len(set(ids)),'Duplicate library ID')
        for l in d['libraries']:
            mids=l['mediaIds']
            require(len(mids)==len(set(mids)) and set(mids)<=allowed,'Invalid library media membership')
            unique(l['playlists'])
            for pl in l['playlists']:playlist(pl,set(mids))
        unique(d['interactions'],'mediaKey'); unique(d['history']); unique(d['followed']); unique(d['themes'])
        followkeys=[(f['url'],f['remoteLibraryId']) for f in d['followed']]
        require(len(followkeys)==len(set(followkeys)),'Duplicate followed collection')
    return d
def pairs(xs):
    d={}
    for k,v in xs:
        require(k not in d,'Duplicate JSON property: '+k)
        d[k]=v
    return d
def invalid_constant(x):raise ValueError('Non-JSON constant: '+x)
def read(path):
    raw=Path(path).read_bytes()
    require(len(raw)<=10*1024*1024,'Document exceeds 10 MiB')
    return validate(json.loads(raw.decode('utf-8'),object_pairs_hook=pairs,parse_constant=invalid_constant))
if __name__=='__main__':
    for path in sys.argv[1:]:
        d=read(path);print(f'VALID {path} ({d["kind"]})')
