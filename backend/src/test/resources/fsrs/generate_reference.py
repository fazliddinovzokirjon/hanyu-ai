# Generates FSRS-6 reference vectors with py-fsrs 6.3.4 (fuzzing off) for the Java port's tests.
import json, sys, random
sys.path.insert(0, sys.argv[1])
from datetime import datetime, timedelta, timezone
from fsrs import Scheduler, Card, Rating, State
s = Scheduler(enable_fuzzing=False)
rng = random.Random(20261204)
cases = []
for n in range(60):
    card = Card()
    t = datetime(2026, 1, 1, 8, 0, tzinfo=timezone.utc)
    steps = []
    for k in range(rng.randint(3, 12)):
        rating = rng.choice([1, 2, 3, 3, 3, 4]) if k else rng.choice([1, 2, 3, 4])
        if k:
            gap = card.due - t
            # review on time, early, or late
            mode = rng.choice(["due", "due", "early", "late", "sameday"])
            if mode == "due": t = card.due
            elif mode == "early": t = t + gap * rng.uniform(0.2, 0.9)
            elif mode == "late": t = card.due + timedelta(hours=rng.randint(1, 24 * 40))
            else: t = t + timedelta(minutes=rng.randint(1, 600))
        card, _ = s.review_card(card, Rating(rating), t)
        steps.append({"at": t.isoformat(), "rating": rating, "state": card.state.name.upper(),
                      "step": card.step, "stability": card.stability, "difficulty": card.difficulty,
                      "due": card.due.isoformat()})
    cases.append(steps)
json.dump({"source": "py-fsrs 6.3.4, Scheduler(enable_fuzzing=False), default parameters", "cases": cases},
          open(sys.argv[2], "w"), indent=1)
print(len(cases), sum(len(c) for c in cases))
