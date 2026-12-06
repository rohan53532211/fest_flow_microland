import tempfile
from pathlib import Path
import database
with tempfile.TemporaryDirectory() as tmp:
    database.DB=Path(tmp)/'test.db'
    import backend as b
    assert len(b.get_events())==15
    assert b.get_event('EV11')['seats_left']==0
    assert b.get_event('EV01')['seats_left']==57
    assert not b.register('EV11','U14')['ok']
    assert not b.register('EV02','U11')['ok']
    assert not b.register('EV01','U14')['ok']
    assert not b.register('EV01','U14',['U01'])['ok']
    r=b.register('EV02','U14'); assert r['ok'],r
    assert not b.register('EV02','U14')['ok']
    assert b.cancel(r['ticket_id'],'U14')['ok']
    assert b.get_event('EV02')['seats_left']==79
    r=b.register('EV02','U14'); assert r['ok']
    assert b.check_in(r['ticket_id'])['ok']
    assert not b.check_in(r['ticket_id'])['ok']
    e=b.get_event('EV02'); e['event_name']='New event'
    r=b.create_event(e); assert r['ok'],r
    assert b.update_event(r['event_id'],{'venue':'New venue'})['ok']
    assert len(b.get_events())==16
    database.init_db(); assert len(b.get_events())==16
    print('All backend smoke tests passed.')
