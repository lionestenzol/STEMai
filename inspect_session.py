"""
inspect_session.py — Multi-hit preservation and event structure inspection
Usage: python inspect_session.py output/heart_on_ice_session.json
"""
import json, sys

session = json.load(open(sys.argv[1]))

print("=" * 80)
print("MULTI-HIT PRESERVATION ANALYSIS")
print("=" * 80)

for stem in session["stems"]:
    name = stem["stem_name"][:50]
    hits = stem["pattern"]["hits"]
    total_steps = len(hits)
    occupied = sum(1 for s in hits if s)
    multi = [(i, s) for i, s in enumerate(hits) if len(s) > 1]

    print(f"\n--- {name} ---")
    print(f"  Total steps:      {total_steps}")
    print(f"  Occupied steps:   {occupied}")
    print(f"  Multi-hit steps:  {len(multi)}")
    print(f"  Density:          {stem['pattern']['density']:.4f} ({stem['pattern']['density']*100:.1f}%)")

    if multi:
        print(f"\n  Multi-hit details (first 15):")
        for idx, events in multi[:15]:
            instruments = [e["instrument"] for e in events]
            velocities = [round(e["velocity"], 3) for e in events]
            times = [round(e["time_sec"], 4) for e in events]
            print(f"    Step {idx:>4}: {len(events)} events")
            print(f"      instruments: {instruments}")
            print(f"      velocities:  {velocities}")
            print(f"      times:       {times}")

    # Check mini-notation vs grid for information loss
    mini = stem["pattern"]["mini_notation"]
    mini_hits = mini.count('x')
    grid_hits = sum(1 for s in hits if s)
    print(f"\n  Mini-notation 'x' count: {mini_hits}")
    print(f"  Grid occupied steps:     {grid_hits}")
    print(f"  Match: {'YES' if mini_hits == grid_hits else 'NO — LOSSY'}")

    # Show first bar of mini-notation
    first_bar = mini.split('|')[0].strip() if '|' in mini else mini[:32]
    print(f"  First bar mini: {first_bar}")


print("\n\n" + "=" * 80)
print("EVENT STRUCTURE SAMPLE (drums stem, first 32 occupied steps)")
print("=" * 80)

drums = None
for s in session["stems"]:
    if "drum" in s["stem_name"].lower():
        drums = s
        break

if drums:
    hits = drums["pattern"]["hits"]
    shown = 0
    for idx, step in enumerate(hits):
        if not step:
            continue
        print(f"\nStep {idx}: {json.dumps(step)}")
        shown += 1
        if shown >= 32:
            break
else:
    print("No drums stem found.")
