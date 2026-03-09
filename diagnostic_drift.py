"""
diagnostic_drift.py — Onset time vs quantized grid index drift analysis
Usage: python diagnostic_drift.py output/heart_on_ice_session.json
"""
import json, sys

session = json.load(open(sys.argv[1]))

print("=" * 80)
print("ONSET DRIFT ANALYSIS")
print("=" * 80)

for stem in session["stems"]:
    name = stem["stem_name"][:50]
    bpm = stem["meta"]["bpm"]
    step_dur = stem["grid"]["step_duration_sec"]
    first_beat = stem["grid"]["first_beat_sec"]
    hits = stem["pattern"]["hits"]

    drifts = []
    print(f"\n{'='*70}")
    print(f"Stem: {name}")
    print(f"BPM={bpm:.4f}  step_dur={step_dur:.6f}s  first_beat={first_beat:.4f}s")
    print(f"{'='*70}")
    print(f"{'Step':>6} {'onset_sec':>11} {'expected_sec':>13} {'drift_ms':>10} {'instrument':>12} {'#evts':>6}")
    print("-" * 65)

    for idx, step_events in enumerate(hits):
        if not step_events:
            continue
        expected = first_beat + idx * step_dur
        for evt in step_events:
            t = evt["time_sec"]
            drift = (t - expected) * 1000
            drifts.append(drift)
            inst = evt.get("instrument", "?")
            print(f"{idx:>6} {t:>11.4f} {expected:>13.6f} {drift:>+10.2f} {inst:>12} {len(step_events):>6}")

    if drifts:
        print(f"\n  Summary: {len(drifts)} events")
        print(f"  Mean drift:   {sum(drifts)/len(drifts):>+.2f} ms")
        print(f"  Max drift:    {max(drifts):>+.2f} ms")
        print(f"  Min drift:    {min(drifts):>+.2f} ms")
        print(f"  |drift| > 50ms: {sum(1 for d in drifts if abs(d) > 50)}")
        print(f"  |drift| > 25ms: {sum(1 for d in drifts if abs(d) > 25)}")

print("\n\n" + "=" * 80)
print("CROSS-STEM TIMING COMPARISON")
print("=" * 80)
if "timing" in session:
    print(f"\nSession canonical timing:")
    print(json.dumps(session["timing"], indent=2))

print(f"\n{'Stem':>30} {'BPM':>10} {'first_beat':>12} {'step_dur':>12} {'beat_dur':>12} {'steps':>7}")
print("-" * 90)
for s in session["stems"]:
    print(f"{s['stem_name'][:30]:>30} {s['meta']['bpm']:>10.4f} {s['grid']['first_beat_sec']:>12.4f} {s['grid']['step_duration_sec']:>12.6f} {s['grid']['beat_duration_sec']:>12.6f} {len(s['pattern']['hits']):>7}")
