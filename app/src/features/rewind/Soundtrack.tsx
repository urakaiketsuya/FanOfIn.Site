import { useEffect, useState } from "react";
import Button from "../../components/ui/Button";

// Quiet pentatonic arpeggio, started only by a user gesture.
export default function Soundtrack() {
  const [audio, setAudio] = useState<AudioContext | null>(null);
  useEffect(() => {
    if (!audio) return;
    let beat = 0;
    function play(context: AudioContext) {
      if (document.hidden) return;
      const osc = context.createOscillator();
      const gain = context.createGain();
      const t = context.currentTime;
      osc.frequency.value =
        220 * 2 ** ([0, 7, 12, 16, 9, 7, 14, 12][beat++ % 8] / 12);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      osc.connect(gain).connect(context.destination);
      osc.start(t);
      osc.stop(t + 1.9);
    }
    play(audio);
    const interval = setInterval(() => play(audio), 620);
    return () => {
      clearInterval(interval);
      void audio.close();
    };
  }, [audio]);
  if (!window.AudioContext) return null;
  return (
    <Button
      aria-pressed={!!audio}
      onClick={() => setAudio(audio ? null : new AudioContext())}
    >
      {audio ? "Mute" : "Music"}
    </Button>
  );
}
