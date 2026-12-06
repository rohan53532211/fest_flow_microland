"""Deterministic clash-free scheduling algorithm for My Fest Planner."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, time

from app.models import Event, Registration
from app.schemas import PlannerExistingBooking, PlannerRequest, PlannerResponse, PlannerSuggestedEvent


def _overlaps(
    date_a: date,
    start_a: time,
    end_a: time,
    date_b: date,
    start_b: time,
    end_b: time,
) -> bool:
    """Strict time overlap check; boundary-touching events do not clash."""
    return date_a == date_b and start_a < end_b and end_a > start_b


def _candidate_score(event: Event, seats_left: int, requested_categories: set[str]) -> int:
    score = 100
    if requested_categories and event.category.lower() in requested_categories:
        score += 30
    if event.team_size_min == 1:
        score += 15
    if event.fee_inr == 0:
        score += 10
    score += min(seats_left, 10)
    return score


def _select_day_optimal(day_candidates: list[tuple[Event, int, int]]) -> list[tuple[Event, int, int]]:
    """Weighted interval scheduling DP for a single fest day (back-to-back allowed)."""
    if not day_candidates:
        return []

    ordered = sorted(
        day_candidates,
        key=lambda item: (item[0].end_time, item[0].start_time, item[0].event_id),
    )
    n = len(ordered)

    # Compute predecessor index p[i]: largest j < i with ordered[j].end_time <= ordered[i].start_time.
    p = [-1] * n
    for i in range(n):
        for j in range(i - 1, -1, -1):
            if ordered[j][0].end_time <= ordered[i][0].start_time:
                p[i] = j
                break

    dp = [0] * n
    take = [False] * n
    for i in range(n):
        include_val = ordered[i][2] + (dp[p[i]] if p[i] >= 0 else 0)
        exclude_val = dp[i - 1] if i > 0 else 0
        if include_val >= exclude_val:
            dp[i] = include_val
            take[i] = True
        else:
            dp[i] = exclude_val
            take[i] = False

    chosen: list[tuple[Event, int, int]] = []
    idx = n - 1
    while idx >= 0:
        if take[idx]:
            chosen.append(ordered[idx])
            idx = p[idx]
        else:
            idx -= 1
    chosen.reverse()
    return chosen


def _participation_note(event: Event) -> str:
    if event.team_size_min > 1:
        return (
            f"Team required ({event.team_size_min}–{event.team_size_max} members including captain). "
            "Select teammates on the event page to register."
        )
    if event.team_size_max > 1:
        return (
            f"Individual or team ({event.team_size_min}–{event.team_size_max} members)."
        )
    return "Individual registration (1 participant)."


def _suggestion_reason(
    event: Event,
    seats_left: int,
    requested_categories: set[str],
    has_existing: bool,
) -> str:
    parts: list[str] = []
    if requested_categories:
        parts.append(f"Matches your {event.category} preference")
    else:
        parts.append(f"{event.category} highlight")

    unit = "participant" if event.team_size_max == 1 else "team"
    parts.append(f"{seats_left} {unit} slot(s) open")
    if event.fee_inr == 0:
        parts.append("free entry")
    if has_existing:
        parts.append("fits around your active bookings with no clashes")
    else:
        parts.append("fits cleanly in your clash-free window")
    return "; ".join(parts) + "."


def build_clash_free_plan(
    *,
    events_with_counts: list[tuple[Event, int]],
    active_registrations: list[Registration],
    preferences: PlannerRequest,
) -> PlannerResponse:
    """Build a deterministic, non-overlapping schedule around existing active bookings."""
    existing_bookings = [
        PlannerExistingBooking(
            registration_id=reg.registration_id,
            event_id=reg.event_id,
            event_name=reg.event.event_name,
            date=reg.event.date,
            start_time=reg.event.start_time,
            end_time=reg.event.end_time,
            venue=reg.event.venue,
        )
        for reg in sorted(
            active_registrations,
            key=lambda r: (r.event.date, r.event.start_time, r.registration_id),
        )
    ]

    registered_event_ids = {reg.event_id for reg in active_registrations}
    requested_categories = {c.strip().lower() for c in preferences.categories if c.strip()}
    preferred_dates = set(preferences.preferred_dates)

    by_day: dict[date, list[tuple[Event, int, int]]] = defaultdict(list)

    for event, reg_count in events_with_counts:
        seats_left = max(event.capacity - reg_count, 0)
        if seats_left <= 0:
            continue
        if event.event_id in registered_event_ids:
            continue
        if preferred_dates and event.date not in preferred_dates:
            continue
        if requested_categories and event.category.lower() not in requested_categories:
            continue
        if preferences.time_window_start is not None and event.start_time < preferences.time_window_start:
            continue
        if preferences.time_window_end is not None and event.end_time > preferences.time_window_end:
            continue
        if preferences.solo_only and event.team_size_min > 1:
            continue
        if preferences.free_only and event.fee_inr > 0:
            continue

        clashes_existing = any(
            _overlaps(
                event.date,
                event.start_time,
                event.end_time,
                booking.date,
                booking.start_time,
                booking.end_time,
            )
            for booking in existing_bookings
        )
        if clashes_existing:
            continue

        score = _candidate_score(event, seats_left, requested_categories)
        by_day[event.date].append((event, reg_count, score))

    selected: list[tuple[Event, int, int]] = []
    for fest_day in sorted(by_day.keys()):
        selected.extend(_select_day_optimal(by_day[fest_day]))

    # Respect max_events by keeping highest-scoring picks, then present chronologically.
    if len(selected) > preferences.max_events:
        selected = sorted(
            selected,
            key=lambda item: (-item[2], item[0].date, item[0].start_time, item[0].event_id),
        )[: preferences.max_events]

    selected.sort(key=lambda item: (item[0].date, item[0].start_time, item[0].event_id))

    has_existing = len(existing_bookings) > 0
    suggestions: list[PlannerSuggestedEvent] = []
    for event, reg_count, _score in selected:
        seats_left = max(event.capacity - reg_count, 0)
        suggestions.append(
            PlannerSuggestedEvent(
                event_id=event.event_id,
                event_name=event.event_name,
                category=event.category,
                date=event.date,
                start_time=event.start_time,
                end_time=event.end_time,
                venue=event.venue,
                capacity=event.capacity,
                team_size_min=event.team_size_min,
                team_size_max=event.team_size_max,
                fee_inr=event.fee_inr,
                description=event.description,
                social_post=event.social_post,
                created_at=event.created_at,
                registration_count=reg_count,
                seats_left=seats_left,
                is_full=False,
                capacity_unit="participant" if event.team_size_max == 1 else "team",
                requires_team=event.team_size_min > 1,
                participation_note=_participation_note(event),
                reason=_suggestion_reason(event, seats_left, requested_categories, has_existing),
            )
        )

    if suggestions:
        note = (
            "These are suggested additions only (not confirmed bookings). "
            "Availability, clashes, and team eligibility are re-checked when you register."
        )
    else:
        note = (
            "No open, non-clashing events matched your selected filters and existing schedule."
        )

    return PlannerResponse(
        suggested_events=suggestions,
        existing_bookings=existing_bookings,
        total_suggested=len(suggestions),
        note=note,
    )
