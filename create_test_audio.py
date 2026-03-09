"""
create_test_audio.py — Generate synthetic audio with known BPM and first-beat offset
Usage: python create_test_audio.py
"""
import numpy as np

sr = 44100
duration = 30  # seconds

# Test case: non-integer BPM with known offset
bpm = 95.5
first_beat = 0.25  # 250ms offset

beat_dur = 60.0 / bpm
step_dur = beat_dur / 4  # 16th notes

# Generate click track
audio = np.zeros(int(sr * duration))
t = first_beat
click_times = []
while t < duration:
    idx = int(t * sr)
    # 1ms click pulse (sharp transient)
    end = min(idx + int(0.001 * sr), len(audio))
    audio[idx:end] = 0.9
    click_times.append(t)
    t += step_dur

# Write as WAV using raw bytes (no soundfile dependency)
import struct, wave

filename = "test_95.5bpm_offset0.25.wav"
audio_int16 = np.clip(audio * 32767, -32768, 32767).astype(np.int16)

with wave.open(filename, 'w') as wf:
    wf.setnchannels(1)
    wf.setsampwidth(2)
    wf.setframerate(sr)
    wf.writeframes(audio_int16.tobytes())

print(f"Created: {filename}")
print(f"  BPM:        {bpm}")
print(f"  first_beat: {first_beat}s")
print(f"  beat_dur:   {beat_dur:.6f}s")
print(f"  step_dur:   {step_dur:.6f}s")
print(f"  clicks:     {len(click_times)}")
print(f"  duration:   {duration}s")
print(f"\nGround truth for verification:")
print(f"  Expected BPM:        {bpm}")
print(f"  Expected first_beat: {first_beat}s")
print(f"  Expected step_dur:   {step_dur:.6f}s")
print(f"  Expected total steps: {len(click_times)}")
