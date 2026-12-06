import sqlite3, csv
from pathlib import Path
BASE = Path(__file__).resolve().parent
DB = BASE / 'festflow.db'

def connect():
    c = sqlite3.connect(DB, timeout=15)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    return c

def init_db():
    with connect() as c:
        c.executescript('''CREATE TABLE IF NOT EXISTS users(user_id TEXT PRIMARY KEY, role TEXT, name TEXT, email TEXT);
        CREATE TABLE IF NOT EXISTS events(event_id TEXT PRIMARY KEY,event_name TEXT,category TEXT,date TEXT,start_time TEXT,end_time TEXT,venue TEXT,capacity INTEGER,team_size_min INTEGER,team_size_max INTEGER,fee_inr INTEGER,description TEXT DEFAULT '',social_post TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS registrations(registration_id TEXT PRIMARY KEY,event_id TEXT REFERENCES events(event_id),user_id TEXT REFERENCES users(user_id),team_name TEXT,team_member_ids TEXT,registered_on TEXT,status TEXT DEFAULT 'active',checked_in INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY);''')
        c.execute('BEGIN IMMEDIATE')
        if c.execute("SELECT 1 FROM metadata WHERE key='seeded'").fetchone(): return
        for table in ('users','events','registrations'):
            with (BASE / (table+'.csv')).open(newline='',encoding='utf-8-sig') as f:
                reader=csv.DictReader(f)
                cols=reader.fieldnames
                c.executemany(f"INSERT INTO {table} ({','.join(cols)}) VALUES ({','.join('?' for _ in cols)})", ([r[k] for k in cols] for r in reader))
        c.execute("INSERT INTO metadata VALUES ('seeded')")
