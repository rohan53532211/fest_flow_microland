# FestFlow backend integration
Place all files in the same directory as app.py. Run pip install -r requirements.txt. Import backend; database seeds automatically once. All retrieval functions return lists of dictionaries (get_event returns one dictionary or None). Mutations return {ok: bool, message: str}, with ticket_id for registration or event_id for event saves.

Participant: get_users(), get_events(), get_event(event_id), register(event_id,user_id,members=None,team_name=''), get_my_registrations(user_id), cancel(ticket_id,user_id). members is a list of IDs, with or without leader. Only owner cancels whole team. Cancelled and checked-in tickets cannot be cancelled again.
Organiser: get_registrations(event_id=None), create_event(data), update_event(event_id,data), check_in(ticket_id), get_attendance(event_id=None). Event data uses CSV field names plus optional description and social_post. Export with pandas.DataFrame(get_registrations()).to_csv(index=False). Filter status='active' for active registration counts. Attendance returns tickets and participants. One team ticket checks in entire team.

Role routing: app.py must restrict organiser screens and calls to Organiser users and participant screens to Participant users using session state. Backend functions for organiser operations are trusted in-process calls, not public endpoints; they do not independently authenticate callers.

FestBot: set GEMINI_API_KEY in environment; optionally GEMINI_MODEL (default gemini-2.5-flash). from festbot import ask_festbot; ask_festbot(question,user_id). Live API not tested here. Do not commit keys or database. Run python test_backend.py for isolated smoke tests.

Capacity counts people, not teams. Existing EV01 team consumes 3 seats. Team leader is included in the team. Adjacent event times are not clashes. Event editing rejects changes that invalidate existing active registrations. README must list actual member names and modules.
