#!/usr/bin/env python3
"""Convertit un CSV de sujets en INSERT SQL. Usage: python scripts/csv_to_sql.py sujets.csv UUID"""
import csv, sys, uuid
if len(sys.argv)!=3: raise SystemExit('Usage: csv_to_sql.py sujets.csv UUID_CONCOURS')
contest=str(uuid.UUID(sys.argv[2]))
with open(sys.argv[1],encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f,delimiter=';'))
if not rows: raise SystemExit('CSV vide')
def q(s):return "'"+str(s).replace("'","''")+"'"
print('begin;')
for i,r in enumerate(rows,1):
 c=r['category'].strip().lower();title=r['title'].strip();pts=int(r['points']);desc=r.get('description','').strip()
 if c not in ('faune','fun','souvenirs') or not title or not 1<=pts<=10:raise SystemExit(f'Ligne {i}: catégorie, titre ou points invalides')
 print(f"insert into public.subjects(contest_id,category,title,points,description,sort_order) values({q(contest)},{q(c)},{q(title)},{pts},{q(desc)},{i});")
print('commit;')
