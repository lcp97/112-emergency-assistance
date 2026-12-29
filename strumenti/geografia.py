#!/usr/bin/env python3
"""Costruisce data/citta.json e data/osm/vie.json da estratti di OpenStreetMap (© OpenStreetMap contributors, ODbL).

Uso: python3 strumenti/geografia.py CARTELLA_ESTRATTI
Gli estratti (base, acqua, vie, civici, osp .json) si scaricano una volta sola con le richieste in strumenti/osm/*.ql.
Le scelte del gioco (città, mezzi, ospedali, vie usate) stanno in data/osm/scelte.json.
"""
import collections, heapq, json, math, pathlib, sys

QUI = pathlib.Path(__file__).resolve().parent.parent
OSM = pathlib.Path(sys.argv[1])
S = json.loads((QUI / 'data/osm/scelte.json').read_text())
O, N, LAT0 = 7.80, 46.25, 45.75  # angolo in alto a sinistra e parallelo di riferimento
KX, KY = 111.32 * math.cos(math.radians(LAT0)) * 10, 111.15 * 10  # unità da 100 m per grado
carica = lambda f: json.loads((OSM / f'{f}.json').read_text())['elements']
xy = lambda la, lo: ((lo - O) * KX, (N - la) * KY)
g = lambda e: [xy(p['lat'], p['lon']) for p in e['geometry']]
arr = lambda p, n=1: [round(p[0], n), round(p[1], n)]


def rdp(p, tol):
    if len(p) < 3: return p
    (x1, y1), (x2, y2) = p[0], p[-1]
    dx, dy = x2 - x1, y2 - y1
    L = math.hypot(dx, dy)
    d = [abs(dy * (x - x1) - dx * (y - y1)) / L if L > 1e-9 else math.hypot(x - x1, y - y1) for x, y in p]
    i = max(range(1, len(p) - 1), key=lambda k: d[k])
    return rdp(p[:i + 1], tol)[:-1] + rdp(p[i:], tol) if d[i] > tol else [p[0], p[-1]]


def dentro(p, poli):
    x, y = p; c = False
    for a in poli:
        for (x1, y1), (x2, y2) in zip(a, a[1:]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c


# --- confini delle quattro province, solo per ritagliare le strade
acqua = carica('acqua')
province = [[g(m) for m in e['members'] if m.get('role') == 'outer' and 'geometry' in m] for e in acqua if e['type'] == 'relation' and e['tags'].get('admin_level') == '6']
province = [p for pr in province for p in pr]

# --- strade: punti ogni 150 m riuniti in celle da 350 m, così le doppie carreggiate diventano una linea sola
CELLA = 3.5
celle = collections.defaultdict(lambda: [0, 0, 0]); archi = {}
CLASSE = {'motorway': 3, 'trunk': 2, 'primary': 2, 'secondary': 1}
W, H = S['riquadro']
strade = []
for e in carica('base'):
    p = g(e); q = [p[0]]
    for a, b in zip(p, p[1:]):
        n = max(1, math.ceil(math.dist(a, b) / 1.5))
        q += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    strade.append((q, CLASSE[e['tags']['highway']]))
k = lambda p: (int(p[0] // CELLA), int(p[1] // CELLA))
for q, _ in strade:
    for p in q: c = celle[k(p)]; c[0] += p[0]; c[1] += p[1]; c[2] += 1
pos = {c: (v[0] / v[2], v[1] / v[2]) for c, v in celle.items()}
buono = {c: 0 <= p[0] <= W and 0 <= p[1] <= H and dentro(p, province) for c, p in pos.items()}
vic = collections.defaultdict(dict)
for q, l in strade:
    for a, b in zip(q, q[1:]):
        a, b = k(a), k(b)
        if a != b and buono[a] and buono[b]: vic[a][b] = vic[b][a] = max(l, vic[a].get(b, 0))
# triangolini delle celle vicine: si toglie il lato più lungo
for a in list(vic):
    for b in list(vic[a]):
        for c in set(vic[a]) & set(vic.get(b, {})):
            if b in vic[a] and math.dist(pos[a], pos[b]) >= max(math.dist(pos[a], pos[c]), math.dist(pos[b], pos[c])) and vic[a][b] <= min(vic[a][c], vic[b][c]): del vic[a][b], vic[b][a]
# solo la parte collegata più grande
visti, meglio = set(), set()
for a in vic:
    if a in visti: continue
    pila, comp = [a], {a}
    while pila:
        for b in vic[pila.pop()]:
            if b not in comp: comp.add(b); pila.append(b)
    visti |= comp
    if len(comp) > len(meglio): meglio = comp
vic = {a: v for a, v in vic.items() if a in meglio}


def catene():
    fatti = set()
    for a in vic:
        if len(vic[a]) == 2 and len(set(vic[a].values())) == 1: continue
        for b in vic[a]:
            if (a, b) in fatti: continue
            c, pr = [a, b], a
            while len(vic[c[-1]]) == 2 and len(set(vic[c[-1]].values())) == 1 and c[-1] != a:
                n = next(x for x in vic[c[-1]] if x != c[-2]); c.append(n)
            fatti |= {(c[0], c[1]), (c[-1], c[-2])}
            yield c, vic[a][b]


# rami morti corti e secondari
for _ in range(3):
    for c, l in list(catene()):
        if l < 3 and (len(vic[c[-1]]) == 1 or len(vic[c[0]]) == 1) and sum(math.dist(pos[x], pos[y]) for x, y in zip(c, c[1:])) < 40:
            for x, y in zip(c, c[1:]): vic[x].pop(y, None); vic[y].pop(x, None)
    vic = {a: v for a, v in vic.items() if v}
nodi, linee = {}, []
nome = {}
for c, l in catene():
    p = rdp([pos[x] for x in c], 1.6)
    for x in p: nome.setdefault(x, f'n{len(nome)}'); nodi[nome[x]] = arr(x)
    linee += [[nome[a], nome[b], l] for a, b in zip(p, p[1:]) if a != b]
linee = [list(x) for x in dict.fromkeys(tuple(x) for x in linee)]

# --- vie
rel, tutte, cur = {}, collections.defaultdict(lambda: collections.defaultdict(list)), None
for e in carica('vie'):
    if e['type'] == 'relation':
        if 'tags' in e: rel[e['id']] = e['tags']['name']
        else: cur = rel[e['id']]
    else: tutte[cur][e['tags']['name']].append((e['id'], xy(e['center']['lat'], e['center']['lon'])))
med = lambda v: sorted(v)[len(v) // 2]
centro = {c: (med([p[0] for w in v.values() for _, p in w]), med([p[1] for w in v.values() for _, p in w])) for c, v in tutte.items()}
geo = {e['id']: g(e) for e in carica('civici') + carica('base') if e['type'] == 'way' and 'geometry' in e and 'highway' in e['tags'] or e['tags'].get('place') == 'square' and 'geometry' in e}
vie = []
for c, n in S['vie']:
    t = tutte[c].get(n)
    if not t: sys.exit(f'Via non trovata su OpenStreetMap: {n}, {c}')
    punti = [p for i, _ in t for p in geo.get(i, [])] or [p for _, p in t]
    q = min(punti, key=lambda p: math.dist(p, centro[c]))
    q = min(punti, key=lambda p: abs(math.dist(p, q) - 1.2)) # non proprio all'incrocio
    vie.append({'comune': c, 'nome': n, 'osm': [i for i, _ in t], 'pos': arr(q, 2), 'punti': [arr(p, 2) for p in {tuple(arr(x)): x for x in punti}.values()]})
for r in S['tratti']:  # strade provinciali: un punto a metà tra due comuni
    A, B = centro[r['tra'][0]], centro[r['tra'][1]]; m = ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
    w = [e for e in carica('base') if e['tags'].get('ref') in r['ref']]
    punti = [p for e in w for p in g(e) if math.dist(p, m) < math.dist(A, B) / 2]
    if not punti: sys.exit(f"Tratto non trovato: {r}")
    q = min(punti, key=lambda p: math.dist(p, m))
    vie.append({'strada': r['ref'][0], 'tra': r['tra'], 'osm': [e['id'] for e in w if any(math.dist(p, m) < math.dist(A, B) / 2 for p in g(e))], 'pos': arr(q, 2), 'punti': [arr(p, 2) for p in punti[::4] + [q]]})
json.dump({'fonte': 'OpenStreetMap, © OpenStreetMap contributors, licenza ODbL 1.0', 'unita': '100 m', 'origine': {'lon': O, 'lat': N, 'kx': round(KX, 3), 'ky': KY}, 'vie': vie}, open(QUI / 'data/osm/vie.json', 'w'), ensure_ascii=False, separators=(',', ':'))

# --- acque
anelli = []
for e in acqua:
    if e['tags'].get('natural') != 'water': continue
    pezzi = [g(e)] if e['type'] == 'way' else [g(m) for m in e['members'] if m.get('role') == 'outer' and 'geometry' in m]
    while pezzi:
        a = pezzi.pop(0)
        while math.dist(a[0], a[-1]) > 0.01:
            i = next((i for i, b in enumerate(pezzi) if min(math.dist(a[-1], b[0]), math.dist(a[-1], b[-1])) < 0.01), None)
            if i is None: break
            b = pezzi.pop(i); a = a + (b if math.dist(a[-1], b[0]) < 0.01 else b[::-1])[1:]
        m = len(a) // 2; a = rdp(a[:m + 1], 0.7)[:-1] + rdp(a[m:], 0.7)
        if len(a) > 6: anelli.append([arr(p) for p in a])
fiumi = [[arr(p) for p in rdp(g(e), 1.2)] for e in acqua if e['tags'].get('waterway') == 'river']
fiumi = [f for f in fiumi if any(-20 < x < W + 20 and -20 < y < H + 20 for x, y in f)]

# --- luoghi del gioco
osp = {(e['type'], e['id']): e.get('center', e) for e in carica('osp')}
P = lambda t, i: xy(osp[t, i]['lat'], osp[t, i]['lon'])
comuni = [{'nome': c, 'pos': arr(centro[c]), 'raggio': r} for c, r in S['comuni']]
luoghi = {f'c-{c}': arr(centro[c]) for c, _ in S['comuni']}
ospedali = []
for o in S['ospedali']:
    luoghi['h-' + o['comune']] = arr(P(*o['osm']))
    ospedali.append({'nome': o['nome'], 'breve': o['breve'], 'nodo': 'h-' + o['comune'], 'cure': o['cure']})
citta = {'nota': 'Creato da strumenti/geografia.py: non modificare a mano. 1 unità = 100 metri, x verso est, y verso sud. Dati © OpenStreetMap contributors, ODbL.', 'nome': S['nome'], 'vista': S['vista'],
         'nodi': nodi, 'luoghi': luoghi, 'strade': linee, 'comuni': comuni, 'laghi': anelli, 'scritte': S['scritte'], 'fiumi': fiumi, 'ospedali': ospedali, 'mezzi': S['mezzi'], 'tipi_mezzo': S['tipi_mezzo']}
for m in S['mezzi']: assert m['nodo'] in luoghi, m
json.dump(citta, open(QUI / 'data/citta.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(nodi), 'nodi', len(linee), 'tratti', len(anelli), 'laghi', len(fiumi), 'fiumi', len(vie), 'vie;', (QUI / 'data/citta.json').stat().st_size // 1024, 'KB')
