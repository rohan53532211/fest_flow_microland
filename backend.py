from database import connect, init_db
from datetime import date, datetime, time
from uuid import uuid4

init_db()

def rows(c, sql, args=()): return [dict(r) for r in c.execute(sql,args)]
def ticket_members(r): return list(dict.fromkeys([r['user_id']] + [x.strip() for x in (r['team_member_ids'] or '').split(';') if x.strip()]))
def active(c): return rows(c,"SELECT * FROM registrations WHERE status='active'")
def events(c):
    regs=active(c)
    result=rows(c,'SELECT * FROM events ORDER BY date,start_time')
    for e in result:
        e['seats_taken']=sum(len(ticket_members(r)) for r in regs if r['event_id']==e['event_id'])
        e['seats_left']=max(0,e['capacity']-e['seats_taken'])
    return result

def get_users():
    with connect() as c: return rows(c,'SELECT * FROM users')
def get_events():
    with connect() as c: return events(c)
def get_event(event_id): return next((e for e in get_events() if e['event_id']==event_id),None)
def get_registrations(event_id=None):
    with connect() as c:
        return rows(c,'SELECT * FROM registrations'+(' WHERE event_id=?' if event_id else ''),(event_id,) if event_id else ())
def get_my_registrations(user_id):
    with connect() as c:
        return [r for r in rows(c,'SELECT r.*, e.event_name,e.date,e.start_time,e.end_time,e.venue FROM registrations r JOIN events e USING(event_id)') if user_id in ticket_members(r)]
def fail(message): return {'ok':False,'message':message}
def success(message,**kwargs): return {'ok':True,'message':message,**kwargs}
def overlap(a,b): return a['date']==b['date'] and a['start_time']<b['end_time'] and b['start_time']<a['end_time']

def register(event_id,user_id,members=None,team_name=''):
    selected=[x.strip() for x in (members.split(';') if isinstance(members,str) else (members or [])) if x.strip()]
    if len(selected)!=len(set(selected)): return fail('Duplicate team member.')
    ids=list(dict.fromkeys([user_id]+selected))
    with connect() as c:
        c.execute('BEGIN IMMEDIATE')
        catalogue={e['event_id']:e for e in events(c)}
        e=catalogue.get(event_id)
        if not e: return fail('Event not found.')
        if len(ids)>e['seats_left']: return fail(f"Not enough seats: {e['seats_left']} remaining.")
        if not e['team_size_min']<=len(ids)<=e['team_size_max']: return fail(f"Team size must be {e['team_size_min']}–{e['team_size_max']}.")
        valid={r['user_id'] for r in rows(c,"SELECT user_id FROM users WHERE role='Participant'")}
        if not set(ids)<=valid: return fail('Every member must be a valid participant.')
        for r in active(c):
            if not set(ids).intersection(ticket_members(r)): continue
            if r['event_id']==event_id: return fail('A team member is already registered for this event.')
            if overlap(e,catalogue[r['event_id']]): return fail('Schedule clash with '+catalogue[r['event_id']]['event_name'])
        ticket='R-'+uuid4().hex[:10].upper()
        c.execute('INSERT INTO registrations VALUES (?,?,?,?,?,?,?,?)',(ticket,event_id,user_id,team_name,';'.join(ids) if len(ids)>1 else '',date.today().isoformat(),'active',0))
        return success('Registration successful.',ticket_id=ticket,registration_id=ticket)

def cancel(ticket_id,user_id):
    with connect() as c:
        c.execute('BEGIN IMMEDIATE')
        r=c.execute('SELECT * FROM registrations WHERE registration_id=?',(ticket_id,)).fetchone()
        if not r or user_id!=r['user_id']: return fail('Only the ticket owner can cancel.')
        if r['status']!='active': return fail('Ticket already cancelled.')
        if r['checked_in']: return fail('Checked-in tickets cannot be cancelled.')
        c.execute("UPDATE registrations SET status='cancelled' WHERE registration_id=?",(ticket_id,))
        return success('Registration cancelled; seats released.')

def check_in(ticket_id):
    with connect() as c:
        c.execute('BEGIN IMMEDIATE')
        r=c.execute('SELECT * FROM registrations WHERE registration_id=?',(ticket_id.strip(),)).fetchone()
        if not r or r['status']!='active': return fail('Invalid or cancelled ticket.')
        if r['checked_in']: return fail('Ticket already checked in.')
        c.execute('UPDATE registrations SET checked_in=1 WHERE registration_id=?',(ticket_id.strip(),))
        return success('Check-in successful.')

def get_attendance(event_id=None):
    regs=[r for r in get_registrations(event_id) if r['status']=='active' and r['checked_in']]
    return {'tickets':len(regs),'participants':sum(len(ticket_members(r)) for r in regs)}

FIELDS=['event_name','category','date','start_time','end_time','venue','capacity','team_size_min','team_size_max','fee_inr','description','social_post']
def save_event(data,event_id=None):
    with connect() as c:
        c.execute('BEGIN IMMEDIATE')
        old=next((e for e in events(c) if e['event_id']==event_id),None) if event_id else None
        if event_id and not old: return fail('Event not found.')
        d={**(old or {'description':'','social_post':''}),**data}
        try:
            d={k:d[k] for k in FIELDS}
            for k in ['capacity','team_size_min','team_size_max','fee_inr']: d[k]=int(d[k])
            d['date']=date.fromisoformat(str(d['date'])).isoformat()
            for k in ['start_time','end_time']: d[k]=time.fromisoformat(str(d[k])).strftime('%H:%M')
            if not all(str(d[k]).strip() for k in ['event_name','category','venue']): raise ValueError()
            if not (0<d['team_size_min']<=d['team_size_max'] and d['capacity']>0 and d['fee_inr']>=0 and d['start_time']<d['end_time']): raise ValueError()
        except (ValueError,KeyError,TypeError): return fail('Invalid event fields, times, capacity or team limits.')
        if old:
            regs=active(c); own=[r for r in regs if r['event_id']==event_id]
            if d['capacity']<old['seats_taken']: return fail('Capacity below current registrations.')
            catalogue={e['event_id']:e for e in events(c)}
            for r in own:
                ids=ticket_members(r)
                if not d['team_size_min']<=len(ids)<=d['team_size_max']: return fail('New team limits invalidate existing tickets.')
                for other in regs:
                    if other['event_id']!=event_id and set(ids).intersection(ticket_members(other)) and overlap(d,catalogue[other['event_id']]): return fail('New timing clashes with existing registrations.')
            c.execute('UPDATE events SET '+','.join(k+'=?' for k in FIELDS)+' WHERE event_id=?',tuple(d.values())+(event_id,))
        else:
            event_id='EV-'+uuid4().hex[:8].upper()
            c.execute('INSERT INTO events (event_id,'+','.join(FIELDS)+') VALUES ('+','.join('?' for _ in range(len(FIELDS)+1))+')',(event_id,*d.values()))
        return success('Event saved.',event_id=event_id)
def create_event(data): return save_event(data)
def update_event(event_id,data): return save_event(data,event_id)
